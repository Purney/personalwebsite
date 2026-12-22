// @vitest-environment node
import { expect, it, vi } from 'vitest';
import action from '../../../scripts/portal-auth0.cjs';

async function run(changes) {
  const deny = vi.fn();
  const setCustomClaim = vi.fn();

  await action.onExecutePostLogin({
    client: { client_id: 'portal' },
    secrets: { PORTAL_CLIENT_ID: 'portal' },
    user: { email: 'person@example.com', email_verified: true },
    transaction: { protocol: 'oidc-basic-profile', prompt: ['login'] },
    authentication: { methods: [{ name: 'passkey', timestamp: new Date().toISOString() }] },
    ...changes,
  }, { access: { deny }, idToken: { setCustomClaim } });

  return { deny, setCustomClaim };
}

it('sets the portal claim only for a fresh interactive passkey login', async () => {
  const { deny, setCustomClaim } = await run({});
  expect(deny).not.toHaveBeenCalled();
  expect(setCustomClaim).toHaveBeenCalledExactlyOnceWith(
    'https://www.william-purnell.com/portal/authentication', 'auth0-passkey-v1'
  );
});

it('signs the latest passkey time when older methods remain in the session', async () => {
  const at = Date.now();
  const passkey = { name: 'passkey', timestamp: new Date(at).toISOString() };
  const older = { name: 'pwd', timestamp: new Date(at - 600000).toISOString() };
  const claim = 'https://www.william-purnell.com/portal/authentication';

  for (const methods of [[older, passkey], [passkey, older], [passkey, passkey]]) {
    const { deny, setCustomClaim } = await run({ authentication: { methods } });
    expect(deny).not.toHaveBeenCalled();
    expect(setCustomClaim).toHaveBeenCalledWith(claim, 'auth0-passkey-timed-v2');
    expect(setCustomClaim).toHaveBeenCalledWith(claim + '/at', at);
  }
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
  const reasons = new Set();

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
      [{ name: 'passkey', timestamp }, { name: 'pwd', timestamp }],
      [{ name: 'passkey', timestamp }, { name: 'pwd', timestamp: new Date(Date.now() + 1000).toISOString() }],
      [{ name: 'passkey', timestamp }, { name: 'pwd' }],
      [{ name: 'passkey', timestamp }, { name: 'recovery', timestamp }],
    ].map((methods) => ({ authentication: { methods } })),
  ]) {
    const { deny, setCustomClaim } = await run(changes);
    expect(deny).toHaveBeenCalledOnce();
    reasons.add(deny.mock.calls[0][0]);
    expect(setCustomClaim).not.toHaveBeenCalled();
  }

  expect(reasons.size).toBe(7);
  expect([...reasons].join(' ')).not.toContain('person@example.com');
});
