// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { ownerRoutes } from '../../../apps/crm/app/workspace.js';
import { POST as events } from '../../../apps/crm/app/api/events/route.js';
import { GET as notifications } from '../../../apps/crm/app/api/notifications/route.js';

const origin = 'https://www.william-purnell.com';
const upstream = 'https://william-purnell-crm.vercel.app/';
const sample = upstream + '?research=demo-detail';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('requires an owner and explicit demo mode, with no writes or arbitrary record selection', async () => {
  const connect = vi.fn();
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const demo = ownerRoutes(auth, connect, false, true);
  const normal = ownerRoutes(auth, connect);

  expect(await (await demo(new Request(sample))).text()).not.toContain('North Quay');
  expect((await normal(new Request(sample))).status).toBe(404);
  expect((await demo(new Request(sample + '&research=demo-audit'))).status).toBe(404);
  expect((await demo(new Request(upstream + '?research=live'))).status).toBe(404);
  expect((await demo(new Request(sample, { method: 'POST', headers: { origin } }))).status).toBe(404);
  expect((await demo(new Request('https://example.com/?research=demo-detail'))).status).toBe(403);
  expect(connect).not.toHaveBeenCalled();
});

it('renders all four fixed examples privately without records, provider requests or edit forms', async () => {
  const connect = vi.fn();
  const auth = { resolveOwner: vi.fn().mockResolvedValue('owner') };
  const demo = ownerRoutes(auth, connect, false, true);
  const outbound = vi.fn();
  vi.stubGlobal('fetch', outbound);

  for (const id of ['detail', 'audit', 'general', 'unknown']) {
    const result = await demo(new Request(upstream + '?research=demo-' + id));
    const html = await result.text();

    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect(result.headers.get('x-robots-tag')).toContain('noindex');
    expect(result.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(html).toContain('Fictional call');
    expect(html).toContain('Draft ready · nothing sent');
    expect(html).toContain('/crm/auth/logout');
    expect(html.match(/<form/g)).toHaveLength(1);
    expect(html).not.toMatch(/<script|<textarea|Save decision|Update answers/);
  }

  expect(auth.resolveOwner.mock.calls[0][0].url).toBe(origin + '/crm?research=demo-detail');
  expect(connect).not.toHaveBeenCalled();
  expect(outbound).not.toHaveBeenCalled();
});

it('blocks both workers during rehearsal even when other switches are present', async () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('CRM_WORKSPACE_ENABLED', 'true');
  vi.stubEnv('CRM_RESEARCH_DEMO', 'true');
  vi.stubEnv('CRM_SYNC_ENABLED', 'true');
  vi.stubEnv('CRM_RECEIVER_TEST_SECRET', 'test-only');
  vi.stubEnv('CRM_MAILGUN_KEY', 'test-only');
  vi.stubEnv('CRON_SECRET', 'a'.repeat(40));

  expect((await events(new Request(upstream + 'api/events', { method: 'POST' }))).status).toBe(404);
  expect((await notifications(new Request(upstream + 'api/notifications'))).status).toBe(404);
});

it('accepts the website rewrite host alongside one example without trusting it for access', async () => {
  const auth = { resolveOwner: vi.fn().mockResolvedValue('owner') };
  const connect = vi.fn();
  const demo = ownerRoutes(auth, connect, false, true);
  const rewritten = sample + '&host=www.william-purnell.com';
  const result = await demo(new Request(rewritten));

  expect(result.status).toBe(200);
  expect(await result.text()).toContain('North Quay Studio');

  for (const url of [sample + '&host=example.com', rewritten + '&host=www.william-purnell.com',
    rewritten + '&research=demo-audit', sample + '&other=1']) {
    expect((await demo(new Request(url))).status).toBe(404);
  }

  expect((await demo(new Request('https://example.com/?host=www.william-purnell.com&research=demo-detail'))).status).toBe(403);
  expect(connect).not.toHaveBeenCalled();
});
