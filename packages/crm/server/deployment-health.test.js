// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { deploymentHealth } from './deployment-health.js';

it('restricts health probes to configured deployments and checks exact builds', async () => {
  const project = 'booking:' + '1'.repeat(32);
  const rows = {
    findOne: async () => ({ project: { deployment: { version: 'v2' }, revision: 5 } }),
    updateOne: vi.fn(),
  };
  const db = { collection: () => rows };
  const run = (host, transport) => deploymentHealth(db, {
    VERCEL_ENV: 'production', CRM_HEALTH_TARGETS: JSON.stringify([{ project, host }]),
  }, transport);
  const request = vi.fn(async () => new Response(null, { status: 204, headers: { 'x-build-version': 'v2' } }));
  await expect(run('example.org', request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  await run('demo.vercel.app', request);
  expect(rows.updateOne.mock.calls[0][1].$set['project.deployment.observed']).toBe('healthy');
  await run('demo.vercel.app', async () => new Response(null, { status: 204 }));
  expect(rows.updateOne.mock.calls[1][1].$set['project.deployment.observed']).toBe('down');
});
