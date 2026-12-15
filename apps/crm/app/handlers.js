import * as oidc from 'openid-client';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { screen } from './screen.js';

const origin = 'https://www.william-purnell.com';
const home = origin + '/crm';
const callback = home + '/auth/callback';
const cookieName = '__Host-crm-check';
const issuer = 'https://accounts.google.com';
const failures = {
  challenge: 'The sign-in request expired or changed. Start again in this tab and allow cookies.',
  exchange: 'Google could not complete the secure sign-in exchange. Please try again.',
  account: 'Use the authorised Google Workspace owner account.',
  signals: 'Google did not supply the required security information. Access stays blocked until Google confirms both MFA and sign-in time.',
  mfa: 'Google did not confirm multi-factor authentication. Sign in to Google with MFA and try again.',
  age: 'Google needs a more recent sign-in. Open this page in a private window and complete Google sign-in with MFA within five minutes.',
};

function googleConfig() {
  const clientId = process.env.CRM_GOOGLE_CLIENT_ID;
  const secret = process.env.CRM_GOOGLE_CLIENT_SECRET;

  if (!clientId || !secret) {
    throw new Error('Missing configuration');
  }

  const config = new oidc.Configuration({
    issuer,
    authorization_endpoint: issuer + '/o/oauth2/v2/auth',
    token_endpoint: 'https://oauth2.googleapis.com/token',
    jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
  }, clientId, secret);
  oidc.enableNonRepudiationChecks(config);

  return config;
}

function redirect(location, token = '') {
  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'private, no-store',
      'Set-Cookie': `${cookieName}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${token ? 300 : 0}`,
    },
  });
}

// This short-lived sign-in check cannot authorise CRM operations or access MongoDB.
export function googleCheck(config, key) {
  const audience = config.clientMetadata().client_id;

  async function seal(payload) {
    return new EncryptJWT(payload)
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuer(home)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .encrypt(key);
  }

  async function deny(reason) {
    return redirect(home + '?check=failed', await seal({ type: 'denied', reason }));
  }

  async function read(request) {
    const entries = (request.headers.get('cookie') ?? '').split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith(cookieName + '='));

    if (entries.length !== 1) {
      return null;
    }

    try {
      const { payload } = await jwtDecrypt(entries[0].slice(cookieName.length + 1), key, {
        issuer: home,
        audience,
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
        maxTokenAge: '5m',
      });

      return payload;
    } catch {
      return null;
    }
  }

  return async function dispatch(request) {
    const url = new URL(request.url);
    const route = url.pathname.replace(/^\/crm(?=\/|$)/, '') || '/';

    if (request.method === 'POST' && request.headers.get('origin') !== origin) {
      return screen('crm', 403, 'Start sign-in from the owner workspace.');
    }

    if (request.method === 'POST' && route === '/auth/logout') {
      return redirect(home);
    }

    if (request.method === 'POST' && route === '/auth/start') {
      const verifier = oidc.randomPKCECodeVerifier();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const target = oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback,
        response_type: 'code',
        scope: 'openid email',
        hd: 'william-purnell.com',
        prompt: 'select_account',
        max_age: '300',
        claims: JSON.stringify({ id_token: { amr: { essential: true }, auth_time: { essential: true } } }),
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce,
      });

      return redirect(target.href, await seal({ type: 'challenge', verifier, state, nonce }));
    }

    const current = await read(request);

    if (route === '/auth/callback' && request.method === 'GET') {
      if (current?.type !== 'challenge' || current.state !== url.searchParams.get('state')) {
        return deny('challenge');
      }

      try {
        const tokens = await oidc.authorizationCodeGrant(config, new URL(callback + url.search), {
          expectedNonce: current.nonce,
          expectedState: current.state,
          pkceCodeVerifier: current.verifier,
          // Check the signed authentication time below to distinguish missing and stale evidence.
          idTokenExpected: true,
        });
        const claims = tokens.claims();

        if (
          claims?.iss !== issuer || claims.aud !== audience || !claims.sub ||
          claims.email !== 'hello@william-purnell.com' || claims.email_verified !== true ||
          claims.hd !== 'william-purnell.com'
        ) {
          return deny('account');
        }

        if (!Array.isArray(claims.amr) || !Number.isSafeInteger(claims.auth_time)) {
          return deny('signals');
        }

        if (!claims.amr.includes('mfa')) {
          return deny('mfa');
        }

        const now = Math.floor(Date.now() / 1000);

        if (claims.auth_time > now + 30 || claims.auth_time < now - 300) {
          return deny('age');
        }

        return redirect(home, await seal({ type: 'verified' }));
      } catch {
        return deny('exchange');
      }
    }

    if (route !== '/' || request.method !== 'GET') {
      return screen('crm', 404, 'This page is unavailable.');
    }

    if (current?.type === 'verified') {
      return screen('crm', 200, 'Google Workspace and MFA verified. This five-minute sign-in check has no access to client data.', 'logout');
    }

    if (current?.type === 'denied' && Object.hasOwn(failures, current.reason)) {
      return screen('crm', 200, failures[current.reason], 'start');
    }

    const message = url.searchParams.has('check')
      ? 'Google sign-in could not be verified. Use your owner account with recent multi-factor authentication.'
      : 'Use your Google Workspace owner account. Recent multi-factor authentication is required.';

    return screen('crm', 200, message, 'start');
  };
}

let dispatch;

export async function handle(request) {
  try {
    if (!dispatch) {
      const key = Buffer.from(process.env.CRM_CHECK_KEY, 'base64url');

      if (key.length !== 32) {
        throw new Error('Invalid key');
      }

      dispatch = googleCheck(googleConfig(), key);
    }

    return await dispatch(request);
  } catch {
    return screen('crm', 503, 'Sign-in is temporarily unavailable.');
  }
}
