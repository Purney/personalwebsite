import assert from 'node:assert/strict';

const origin = 'https://www.william-purnell.com';
const pages = [
  ['/', null],
  ['/crm', 'Sign in with passkey'],
  ['/crm?report=invoice-' + 'a'.repeat(64), 'Sign in with Google'],
  ['/crm?report=payments', 'Sign in with Google'],
  ['/crm?report=templates', 'Sign in with Google'],
  ['/crm?report=overview', 'Sign in with Google'],
  ['/crm?clients=all', 'Sign in with Google'],
  ['/crm?clients=schedule', 'Sign in with Google'],
  ['/crm?clients=client', 'Sign in with Google'],
  ['/crm?security=manage', 'To add or remove an owner passkey'],
  ['/crm?security=setup', 'This setup request expired'],
  ['/crm?security=verify', 'This sign-in expired'],
  ['/portal', 'Activate your invitation'],
  ['/portal/device', 'Sign in with a saved passkey'],
];

for (const [path, expected] of pages) {
  const response = await fetch(origin + path, {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
  });
  assert.equal(response.status, 200, path + ' unexpected status ' + response.status);
  assert.match(response.headers.get('content-type') || '', /text\/html/i);
  const html = await response.text();
  assert.ok(html.length > 200, path + ' returned an empty page');

  const policy = response.headers.get('content-security-policy') || '';
  assert.ok(policy.includes("base-uri 'none'"), path + ' missing base protection');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');

  if (expected) {
    assert.ok(policy.includes("frame-ancestors 'none'") && policy.includes("default-src 'none'"),
      path + ' missing private page restrictions');
    const cache = response.headers.get('cache-control') || '';
    assert.ok(/\bno-store\b/i.test(cache) && /\bprivate\b/i.test(cache), path + ' missing private no-store');
    assert.ok(html.includes(expected), path + ' expected sign-in state is missing');
    assert.ok(!/North Quay Studio|Cedar Works|Project reviews|Service forecast/i.test(html),
      path + ' unexpected workspace content');
    assert.ok(!response.headers.get('set-cookie')?.includes('-session='), path + ' unexpected session');
  }

  if (path === '/crm') {
    assert.ok(html.includes('Set up first passkey') && html.includes('/crm/auth/start?setup=desktop'));
  }

  console.log('Passed', path);
}

const ownerStart = (from) => fetch(origin + '/crm?security=signin', {
  method: 'POST', redirect: 'error', headers: { Origin: from, 'Content-Type': 'application/json' },
  body: '{}', signal: AbortSignal.timeout(30000),
});

assert.equal((await ownerStart('https://example.invalid')).status, 403);
const ownerChallenge = await ownerStart(origin);
assert.equal(ownerChallenge.status, 200);
assert.match(ownerChallenge.headers.get('cache-control'), /no-store/);
assert.match(ownerChallenge.headers.get('set-cookie'), /__Host-crm-step=.+Secure; HttpOnly/);
assert.doesNotMatch(ownerChallenge.headers.get('set-cookie'), /crm-session/);
const ownerOptions = await ownerChallenge.json();
assert.equal(ownerOptions.rpId, new URL(origin).hostname);
assert.equal(ownerOptions.userVerification, 'required');
assert.deepEqual(ownerOptions.allowCredentials || [], []);
console.log('Passed direct owner challenge, origin and device privacy checks');

const endpoint = origin + '/portal/device';
const submit = (action, from = origin) => fetch(endpoint, {
  method: 'POST', redirect: 'error', headers: { Origin: from, 'Content-Type': 'application/json' },
  body: JSON.stringify({ action }), signal: AbortSignal.timeout(30000),
});

assert.equal((await submit('setup')).status, 403);
assert.equal((await submit('authenticate', 'https://example.invalid')).status, 403);
const challenge = await submit('authenticate');
assert.equal(challenge.status, 200);
assert.match(challenge.headers.get('set-cookie') || '', /__Host-device-flow=.+HttpOnly; Secure; SameSite=Strict/i);
const { options } = await challenge.json();
assert.equal(options.rpId, new URL(origin).host);
assert.equal(options.userVerification, 'required');
console.log('Passed private setup, origin and passkey challenge checks');
