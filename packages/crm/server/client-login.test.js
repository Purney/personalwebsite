// @vitest-environment node
import { expect, it, vi } from 'vitest';
import challenge from '../../../scripts/portal-work-mfa.cjs';
import verify from '../../../scripts/portal-auth0.cjs';
import registration from '../../../scripts/portal-registration.cjs';
import { welcome } from '../../../apps/crm/app/portal/client.js';
import { POST } from '../../../apps/crm/app/api/portal-registration/route.js';
import { loginConnections, workProof } from './client-login.js';

const secrets = {
  PORTAL_CONNECTION_GOOGLE: 'google-work', PORTAL_CONNECTION_MICROSOFT: 'entra',
  PORTAL_CONNECTION_REGISTER: 'registration', PORTAL_CLIENT_ID: 'portal',
};

function context(strategy, name) {
  const metadata = {};
  const event = {
    secrets, client: { client_id: 'portal' }, connection: { strategy, name },
    user: { email: 'tester@example.invalid', email_verified: true, enrolledFactors: [{ type: 'otp' }] },
    transaction: { protocol: 'oidc-basic-profile', prompt: ['login'], metadata,
      redirect_uri: 'https://www.william-purnell.com/portal/auth/callback' },
    authentication: { methods: [{ name: 'federated', timestamp: new Date(Date.now() - 1000).toISOString() }] },
  };
  const claims = {};
  const api = {
    access: { deny: vi.fn() },
    transaction: { setMetadata: (key, value) => { metadata[key] = value; } },
    authentication: { challengeWith: vi.fn(), enrollWith: vi.fn() },
    idToken: { setCustomClaim: (key, value) => { claims[key] = value; } },
  };

  return { event, api, claims };
}

it.each([['google', 'google-oauth2', 'google-work'], ['microsoft', 'waad', 'entra']])(
  'requires completed OTP after a %s challenge', async (method, strategy, name) => {
    const { event, api, claims } = context(strategy, name);
    const attempt = { method, startedAt: new Date() };
    await challenge.onExecutePostLogin(event, api);
    expect(api.authentication.challengeWith).toHaveBeenCalledWith({ type: 'otp' });
    event.authentication.methods.push({ name: 'mfa', type: 'otp', timestamp: new Date().toISOString() });
    await verify.onExecutePostLogin(event, api);
    expect(api.access.deny).not.toHaveBeenCalled();
    claims.auth_time = Math.floor(Date.now() / 1000);
    expect(workProof(claims, attempt, loginConnections(secrets), Date.now())).toBe(true);
  }
);

it('rejects stale or missing MFA, unapproved connections, email fallback and unverified users', async () => {
  for (const kind of ['stale', 'missing', 'wrong', 'email', 'unverified', 'no-challenge']) {
    const { event, api, claims } = context('waad', kind === 'wrong' ? 'other' : 'entra');
    event.user.email_verified = kind !== 'unverified';
    event.user.enrolledFactors = [];

    if (kind !== 'no-challenge') {
      await challenge.onExecutePostLogin(event, api);
    }

    if (kind !== 'missing') {
      event.authentication.methods.push({ name: 'mfa', type: kind === 'email' ? 'email' : 'otp',
        timestamp: new Date(Date.now() - (kind === 'stale' ? 500 : 0)).toISOString() });
    } else {
      expect(api.authentication.enrollWith).toHaveBeenCalledWith({ type: 'otp' });
    }

    await verify.onExecutePostLogin(event, api);
    expect(api.access.deny).toHaveBeenCalled();
    expect(claims).toEqual({});
  }
});

it('shows only configured options and rejects duplicate connections', () => {
  expect(welcome({})).not.toContain('Google');
  expect(welcome(secrets)).toContain('Continue with Microsoft');
  expect(welcome(secrets)).toContain('Continue with Google');
  expect(() => loginConnections({ ...secrets, PORTAL_CONNECTION_GOOGLE: 'entra' })).toThrow();
});

it('keeps the registration gate closed without authorisation and on upstream denial', async () => {
  expect((await POST(new Request('https://example.invalid', { method: 'POST' }))).status).toBe(404);
  const { event, api } = context('auth0', 'registration');
  event.secrets = { ...secrets, PORTAL_REGISTRATION_SECRET: 'x'.repeat(48) };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 403 }));

  try {
    await registration.onExecutePreUserRegistration(event, api);
    expect(api.access.deny).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
