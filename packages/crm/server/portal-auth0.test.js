// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import action from '../../../scripts/portal-auth0.cjs';

async function run(changes, execute = action.onExecutePostLogin) {
  const deny = vi.fn();
  const setCustomClaim = vi.fn();

  await execute({
    client: { client_id: 'portal' },
    secrets: { PORTAL_CLIENT_ID: 'portal' },
    user: { email: 'person@example.com', email_verified: true },
    transaction: { protocol: 'oidc-basic-profile', prompt: ['login'] },
    authentication: { methods: [{ name: 'passkey', timestamp: new Date().toISOString() }] },
    ...changes,
  }, { access: { deny }, idToken: { setCustomClaim } });

  return { deny, setCustomClaim };
}

it('limits temporary password setup to one verified subject without issuing passkey evidence', async () => {
  const user = { user_id: 'auth0|test', email: 'pilot@example.com', email_verified: true };
  const pin = createHash('sha256').update(['https://dev-vuyze785gwn4gtrj.eu.auth0.com/', user.user_id, user.email].join('\n')).digest('hex');
  const transaction = {
    protocol: 'oidc-basic-profile', prompt: ['login'], requested_scopes: ['openid', 'email'],
    redirect_uri: 'https://www.william-purnell.com/crm/auth/passkey',
  };
  const setup = {
    user, transaction, connection: { name: 'william-portal-clients' },
    authentication: { methods: [{ name: 'pwd', timestamp: new Date().toISOString() }] },
  };
  const execute = (event, api) => action.checkLogin(event, api, pin, Date.now() + 60000);
  const result = await run(setup, execute);
  expect(result.deny).not.toHaveBeenCalled();
  expect(result.setCustomClaim).toHaveBeenCalledExactlyOnceWith('https://www.william-purnell.com/portal/setup', 'password-only');

  for (const change of [
    { user: { ...user, user_id: 'other' } }, { user: { ...user, email_verified: false } },
    { transaction: { ...transaction, redirect_uri: 'https://www.william-purnell.com/portal/auth/callback' } },
    { transaction: { ...transaction, requested_scopes: ['openid', 'offline_access'] } },
    { connection: { name: 'other' } },
  ]) {
    const blocked = await run({ ...setup, ...change }, execute);
    expect(blocked.deny).toHaveBeenCalledOnce();
    expect(blocked.setCustomClaim).not.toHaveBeenCalled();
  }

  expect((await run(setup)).deny).toHaveBeenCalledOnce();
  expect((await run(setup, (event, api) => action.checkLogin(event, api, pin, Date.now() - 1))).deny).toHaveBeenCalledOnce();
});

it('sets the portal claim only for a fresh interactive passkey login', async () => {
  const { deny, setCustomClaim } = await run({});
  expect(deny).not.toHaveBeenCalled();
  expect(setCustomClaim).toHaveBeenCalledExactlyOnceWith(
    'https://www.william-purnell.com/portal/authentication', 'auth0-passkey-v1'
  );
});

it('does not modify login for unrelated applications or missing client configuration', async () => {
  for (const settings of [{ client: { client_id: 'other' } }, { secrets: {} }]) {
    const { deny, setCustomClaim } = await run(settings);
    expect(deny).not.toHaveBeenCalled();
    expect(setCustomClaim).not.toHaveBeenCalled();
  }
});

it('denies stale or ambiguous evidence, recovery, silent authentication and unverified email', async () => {
  const timestamp = new Date().toISOString();

  for (const changes of [
    { user: { email: 'person@example.com', email_verified: false } },
    { transaction: { protocol: 'oidc-basic-profile', prompt: ['none'] } },
    { transaction: { protocol: 'oauth2-refresh-token', prompt: ['login'] } },
    { authentication: undefined },
    ...[
      [{ name: 'passkey' }],
      [{ name: 'passkey', timestamp: 'invalid' }],
      [{ name: 'passkey', timestamp: new Date(Date.now() - 310000).toISOString() }],
      [{ name: 'passkey', timestamp: new Date(Date.now() + 60000).toISOString() }],
      [{ name: 'pwd', timestamp }],
      [{ name: 'passkey', timestamp }, { name: 'recovery', timestamp }],
    ].map((methods) => ({ authentication: { methods } })),
  ]) {
    const { deny, setCustomClaim } = await run(changes);
    expect(deny).toHaveBeenCalledOnce();
    expect(setCustomClaim).not.toHaveBeenCalled();
  }
});
