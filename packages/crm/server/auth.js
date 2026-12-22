import { createHash, randomBytes } from 'node:crypto';
import * as oidc from 'openid-client';
import { createPortalReader, validId } from './portal-access.js';
import { invitationDigest } from './invitations.js';
import { workProof } from './client-login.js';

const minute = 60000;
const sessionLifetime = 8 * 60 * minute;
const idleLifetime = 20 * minute;

function configured(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function secureUrl(value) {
  if (!configured(value) || !URL.canParse(value)) {
    return false;
  }

  const url = new URL(value);

  return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function cookieId(request, name) {
  const matches = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='));

  if (matches.length !== 1) {
    return null;
  }

  const value = matches[0].slice(name.length + 1);

  return /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
}

function cookie(name, value, seconds) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

function respond(status, location, cookies = []) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });

  if (location) {
    headers.set('Location', location);
  }

  for (const value of cookies) {
    headers.append('Set-Cookie', value);
  }

  return new Response(null, { status, headers });
}

export async function createAuthIndexes(db) {
  await db.collection('identities').createIndex({ issuer: 1, subject: 1 }, { unique: true });

  for (const name of ['login_attempts', 'sessions', 'login_limits']) {
    await db.collection(name).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }
}

// Each deployment supplies its own confidential OIDC client and isolated auth database.
export function createAuth({ app, db, config, origin, ownerSubject, ownerAcr, portalAcr, redeem, accounts, probe, pilotPin, cedarPin, connections }) {
  const owner = app === 'crm';
  const metadata = config.serverMetadata();
  const issuer = metadata.issuer;
  const audience = config.clientMetadata().client_id;
  const googleOwner = owner && issuer === 'https://accounts.google.com';
  const requiredAcr = owner ? ownerAcr : portalAcr;
  const auth0Passkey = !owner && requiredAcr === 'auth0-passkey-v1';
  const pilot = pilotPin !== undefined;

  if (cedarPin !== undefined && (!pilot || typeof cedarPin !== 'string' ||
      !/^[a-f0-9]{64}$/.test(cedarPin) || cedarPin === pilotPin)) {
    throw new Error('Invalid second test identity');
  }

  if (pilot && (!auth0Passkey || probe || redeem || typeof pilotPin !== 'string' || !/^[a-f0-9]{64}$/.test(pilotPin))) {
    throw new Error('Invalid portal pilot');
  }

  if (probe && (!auth0Passkey || redeem || !/^[a-f0-9]{64}$/.test(probe.pin) ||
      !/^[a-f0-9]{64}$/.test(probe.binding))) {
    throw new Error('Invalid passkey test');
  }

  if (
    (!owner && app !== 'portal') ||
    !secureUrl(origin) || new URL(origin).origin !== origin ||
    ![issuer, metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri].every(secureUrl) ||
    !configured(audience) ||
    (googleOwner && ownerAcr !== 'google-mfa') ||
    !configured(requiredAcr) || /\s/.test(requiredAcr) ||
    (owner && !configured(ownerSubject))
  ) {
    throw new Error('Invalid application identity configuration');
  }

  oidc.enableNonRepudiationChecks(config);

  const namespace = pilot ? 'portal-pilot' : app;
  const context = { app: namespace, issuer, audience, origin };
  const attempts = db.collection('login_attempts');
  const sessions = db.collection('sessions');
  const identities = db.collection('identities');
  const loginCookie = probe ? '__Host-portal-probe' : '__Host-' + namespace + '-login';
  const sessionCookie = '__Host-' + namespace + '-session';
  const base = googleOwner ? origin + '/crm' : owner ? origin : origin + '/portal';
  const callback = probe ? origin + '/crm/auth/passkey' : base + '/auth/callback';
  const pilotSubject = pilot ? digest('portal-pilot:' + pilotPin) : null;
  const cedarSubject = cedarPin ? digest('portal-cedar:' + pilotPin + ':' + cedarPin) : null;
  const challengeContext = { ...context, probe: probe?.binding ?? cedarSubject ?? pilotSubject };
  const workPolicies = auth0Passkey && accounts && !pilot && !probe
    ? ['google', 'microsoft'].filter((key) => connections?.[key]).map((key) => 'work-mfa-v1:' + key + ':' + connections[key])
    : [];

  function sameOriginPost(request) {
    return request.method === 'POST' && new URL(request.url).origin === origin &&
      request.headers.get('origin') === origin;
  }

  async function start(request, invitation, method = 'passkey') {
    if (!sameOriginPost(request)) {
      return respond(403);
    }

    const invite = invitationDigest(invitation);
    const selected = method !== 'passkey';

    if (selected && (!auth0Passkey || !accounts || pilot || probe ||
        !['google', 'microsoft', 'register'].includes(method) || !connections?.[method] ||
        (method === 'register' && !invite))) {
      return respond(403);
    }

    if (invitation !== undefined && (owner || !invite || typeof redeem !== 'function')) {
      return respond(403);
    }

    // Bound outstanding challenges even if the edge limiter is unavailable.
    const bucket = Math.floor(Date.now() / minute);
    const limit = await db.collection('login_limits').findOneAndUpdate(
      { _id: namespace + ':' + bucket },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * minute) } },
      { upsert: true, returnDocument: 'after' }
    );

    if (limit.count > 60) {
      return respond(429);
    }

    const token = randomBytes(32).toString('hex');
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: callback,
      scope: googleOwner || !owner ? 'openid email' : 'openid',
      response_type: 'code',
      code_challenge_method: 'S256',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      state,
      nonce,
      ...(!googleOwner ? { max_age: '300' } : {}),
      ...(!googleOwner && !auth0Passkey ? { acr_values: requiredAcr } : {}),
      ...(auth0Passkey ? { prompt: 'login' } : {}),
      ...(selected ? { connection: connections[method] } : {}),
      ...(method === 'register' ? { screen_hint: 'signup' } : {}),
      ...(googleOwner ? {
        hd: 'william-purnell.com',
        prompt: 'select_account',
        claims: JSON.stringify({ id_token: { amr: { essential: true }, auth_time: { essential: true } } }),
      } : {}),
    });

    await attempts.insertOne({
      ...challengeContext,
      _id: digest(token),
      invite,
      method,
      verifier,
      state,
      nonce,
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 5 * minute),
    });

    return respond(303, url.href, [cookie(loginCookie, token, 300)]);
  }

  async function identity(subject) {
    if (typeof subject !== 'string' || !subject || (owner && subject !== ownerSubject)) {
      return null;
    }

    if (pilot) {
      const allowed = subject === pilotSubject || subject === cedarSubject;

      return allowed ? { _id: subject.slice(0, 32), subject, version: 1 } : null;
    }

    const user = !owner && accounts ? await accounts.identity(issuer, subject)
      : await identities.findOne({ issuer, subject, active: true });

    if (
      !user || user.issuer !== issuer || user.subject !== subject || user.active !== true ||
      typeof user._id !== 'string' || !/^[a-f0-9]{32}$/.test(user._id) ||
      !Number.isSafeInteger(user.version) || user.version < 1
    ) {
      return null;
    }

    return user;
  }

  async function finish(request) {
    const url = new URL(request.url);
    const id = cookieId(request, loginCookie);
    const clear = cookie(loginCookie, '', 0);

    function denied(reason) {
      const response = respond(403, null, reason === 'challenge' ? [] : [clear]);

      if (googleOwner) {
        response.headers.set('X-CRM-Signin', reason);
      } else if (pilot) {
        response.headers.set('X-Pilot-Signin', reason);
      }

      return response;
    }

    if (!id || request.method !== 'GET' || url.origin + url.pathname !== callback) {
      return denied('challenge');
    }

    const attempt = await attempts.findOneAndDelete({
      ...challengeContext,
      _id: id,
      state: url.searchParams.get('state'),
      expiresAt: { $gt: new Date() },
    });

    if (!attempt) {
      return denied('challenge');
    }

    let claims;

    try {
      const tokens = await oidc.authorizationCodeGrant(config, url, {
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        pkceCodeVerifier: attempt.verifier,
        ...(googleOwner ? { idTokenExpected: true } : { maxAge: 300 }),
      });

      claims = tokens.claims();
    } catch {
      return denied(pilot && url.searchParams.has('error') ? 'provider' : 'exchange');
    }

    const evidence = auth0Passkey ? claims?.['https://www.william-purnell.com/portal/authentication'] : claims?.acr;

    if (auth0Passkey && claims?.['https://www.william-purnell.com/portal/setup'] !== undefined) {
      return denied('setup');
    }

    const work = auth0Passkey && accounts && !pilot && !probe &&
      ['google', 'microsoft'].includes(attempt.method);
    const timedPasskey = auth0Passkey && evidence === 'auth0-passkey-timed-v2';

    if (!claims || claims.aud !== audience ||
        (work ? !workProof(claims, attempt, connections, Date.now()) :
          !googleOwner && !timedPasskey && evidence !== requiredAcr)) {
      return denied('proof');
    }

    if (timedPasskey) {
      const at = claims['https://www.william-purnell.com/portal/authentication/at'];
      const started = attempt.startedAt?.getTime();
      const now = Date.now();

      if (!Number.isSafeInteger(at) || !Number.isFinite(started) || at < started ||
          at < now - 300000 || at > now + 30000 || !Number.isSafeInteger(claims.auth_time) ||
          Math.abs(claims.auth_time * 1000 - at) > 5000) {
        return denied('freshness');
      }
    }

    if (googleOwner) {
      if (claims.hd !== 'william-purnell.com' || claims.email !== 'hello@william-purnell.com' ||
          claims.email_verified !== true || typeof claims.sub !== 'string' || !claims.sub ||
          digest(issuer + '\n' + claims.sub) !== ownerSubject) {
        return denied('account');
      }

      if (!Array.isArray(claims.amr) || !Number.isSafeInteger(claims.auth_time) ||
          claims.auth_time <= 0 || !Number.isSafeInteger(claims.iat)) {
        return denied('signals');
      }

      // Google can reuse an MFA session. Require a fresh token for this specific challenge.
      const now = Math.floor(Date.now() / 1000);
      const started = Math.floor(attempt.startedAt?.getTime() / 1000);

      if (!Number.isFinite(started) || claims.iat < Math.max(started - 30, now - 300) ||
          claims.iat > now + 30 || claims.auth_time > Math.min(now, claims.iat) + 30) {
        return denied('age');
      }

      if (!claims.amr.includes('mfa')) {
        return denied('mfa');
      }
    }

    let testSubject;

    if (!owner) {
      const now = Math.floor(Date.now() / 1000);

      if (claims.email_verified !== true || typeof claims.email !== 'string' || !claims.email ||
          !Number.isSafeInteger(claims.auth_time) || claims.auth_time < now - 300 || claims.auth_time > now + 30) {
        return denied('freshness');
      }

      // A probe can attest to one identity only. Never enter the session or invitation paths.
      if (probe) {
        const matches = typeof claims.sub === 'string' &&
          digest([issuer, claims.sub, claims.email].join('\n')) === probe.pin;

        return respond(matches ? 204 : 403, null, [clear]);
      }

      if (pilot) {
        if (typeof claims.sub !== 'string' || !claims.sub) {
          return respond(403, null, [clear]);
        }

        const pin = digest([issuer, claims.sub, claims.email].join('\n'));
        testSubject = pin === pilotPin ? pilotSubject : pin === cedarPin ? cedarSubject : null;

        if (!testSubject) {
          return denied('identity');
        }
      }

      if (attempt.invite) {
        let accepted;

        try {
          accepted = await redeem?.(attempt.invite, {
            issuer, subject: claims.sub, email: claims.email,
          });
        } catch {
          return denied('invitation');
        }

        if (accepted !== true) {
          return respond(403, null, [clear]);
        }
      }
    }

    // Match the confirmed fingerprint displayed during the isolated enrolment check.
    const subject = testSubject ?? (googleOwner ? digest(issuer + '\n' + claims.sub) : claims.sub);
    const user = await identity(subject);

    if (!user || (!owner && !pilot && user.email !== claims.email)) {
      return respond(403, null, [clear]);
    }

    if (accounts?.recordLogin) {
      await accounts.recordLogin(user._id, work ? attempt.method : 'passkey');
    }

    const previous = cookieId(request, sessionCookie);

    if (previous) {
      await sessions.deleteOne({ ...context, _id: previous });
    }

    const token = randomBytes(32).toString('hex');
    const now = Date.now();

    await sessions.insertOne({
      ...context,
      _id: digest(token),
      identityId: user._id,
      subject: user.subject,
      version: user.version,
      acr: work ? 'work-mfa-v1:' + attempt.method + ':' + connections[attempt.method] : requiredAcr,
      lastSeen: new Date(now),
      expiresAt: new Date(now + sessionLifetime),
    });

    return respond(303, base === origin ? origin + '/' : base, [clear, cookie(sessionCookie, token, sessionLifetime / 1000)]);
  }

  async function resolve(request) {
    const id = cookieId(request, sessionCookie);

    if (!id || new URL(request.url).origin !== origin) {
      return null;
    }

    const now = Date.now();
    const session = await sessions.findOneAndUpdate({
      ...context,
      _id: id,
      acr: workPolicies.length ? { $in: [requiredAcr, ...workPolicies] } : requiredAcr,
      expiresAt: { $gt: new Date(now) },
      lastSeen: { $gt: new Date(now - idleLifetime) },
    }, { $max: { lastSeen: new Date(now) } });

    if (!session) {
      return null;
    }

    const user = await identity(session.subject);

    if (!user || user._id !== session.identityId || user.version !== session.version) {
      // A later reinstatement must require a fresh sign-in.
      await sessions.deleteOne({ ...context, _id: id, identityId: session.identityId });
      return null;
    }

    return user._id;
  }

  async function logout(request) {
    if (!sameOriginPost(request)) {
      return respond(403);
    }

    const id = cookieId(request, sessionCookie);

    if (id) {
      await sessions.deleteOne({ ...context, _id: id });
    }

    const expired = [cookie(sessionCookie, '', 0)];

    if (pilot) {
      expired.push(cookie(loginCookie, '', 0));
    }

    return respond(204, null, expired);
  }

  if (probe) {
    return { start, finish };
  }

  if (owner) {
    return { start, finish, logout, resolveOwner: resolve };
  }

  if (pilot) {
    async function projectFor(request) {
      const id = await resolve(request);

      if (id === pilotSubject.slice(0, 32)) {
        return 'north';
      }

      return cedarSubject && id === cedarSubject.slice(0, 32) ? 'cedar' : null;
    }

    return { start, finish, logout, projectFor, signedIn: async (request) => Boolean(await projectFor(request)) };
  }

  return {
    start,
    finish,
    logout,
    resolveClient: resolve,
    async signedIn(request) {
      return Boolean(await resolve(request));
    },
    async agreements(request, portalDb) {
      const identityId = await resolve(request);

      if (!validId(identityId)) {
        return [];
      }

      const rows = await portalDb.collection('portal_memberships').find({
        identityId, status: 'active', depositVerified: true,
      }, { projection: { agreementId: 1, identityId: 1 } }).limit(50).toArray();
      const visible = [];

      for (const row of rows) {
        if (row.identityId === identityId && validId(row.agreementId) && await createPortalReader(portalDb,
          () => resolve(request))(row.agreementId)) {
          visible.push(row.agreementId);
        }
      }

      return visible;
    },

    readOverview(request, portalDb, agreementId) {
      return createPortalReader(portalDb, () => resolve(request))(agreementId);
    },
  };
}
