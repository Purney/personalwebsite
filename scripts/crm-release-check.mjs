import assert from 'node:assert/strict';

const origin = 'https://www.william-purnell.com';
const pages = [
  ['/', null],
  ['/crm', 'Sign in with Google'],
  ['/crm?report=overview', 'Sign in with Google'],
  ['/portal', 'Test access only'],
];

for (const [path, expected] of pages) {
  const response = await fetch(origin + path, {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
  });
  assert.equal(response.status, 200, path + ' unexpected status ' + response.status);
  assert.match(response.headers.get('content-type') || '', /text\/html/i);
  const html = await response.text();
  assert.ok(html.length > 200, path + ' returned an empty page');

  if (expected) {
    const cache = response.headers.get('cache-control') || '';
    assert.ok(/\bno-store\b/i.test(cache) && /\bprivate\b/i.test(cache), path + ' missing private no-store');
    assert.ok(html.includes(expected), path + ' expected sign-in state is missing');
    assert.ok(!/North Quay Studio|Cedar Works|Activate your invitation|Project reviews|Service forecast/i.test(html),
      path + ' unexpected workspace content');
    assert.ok(!response.headers.get('set-cookie')?.includes('-session='), path + ' unexpected session');
  }

  console.log('Passed', path);
}
