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

it('records outages, waits for the right build to recover and stops at service end', async () => {
  const project = 'booking:' + '2'.repeat(32);
  const host = 'example-client.vercel.app';
  const env = { VERCEL_ENV: 'production', CRM_HEALTH_TARGETS: JSON.stringify([{ project, host }]) };
  const start = Date.now();
  const state = { deployment: { version: 'v2', observed: 'healthy' }, revision: 4, end: start + 900000 };
  const rows = {
    findOne: async () => ({ project: state }),
    updateOne: vi.fn(async (filter, update) => {
      expect(filter).toEqual({ _id: project, 'project.revision': state.revision, 'project.deployment.version': 'v2' });
      state.deployment.observed = update.$set['project.deployment.observed'];
      state.deployment.checked = update.$set['project.deployment.checked'];
      state.revision += update.$inc?.['project.revision'] ?? 0;
    }),
  };
  const response = (version) => new Response(null, { status: 204, headers: { 'x-build-version': version } });
  const transport = vi.fn().mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce(response('v1')).mockResolvedValueOnce(response('v2'));
  const run = (elapsed) => deploymentHealth({ collection: () => rows }, env, transport, start + elapsed);

  await run(0);
  expect(state).toMatchObject({ revision: 5, deployment: { observed: 'down' } });
  await run(299999);
  expect(transport).toHaveBeenCalledTimes(1);
  await run(300000);
  expect(state).toMatchObject({ revision: 5, deployment: { observed: 'down' } });
  await run(600000);
  expect(state).toMatchObject({ revision: 6, deployment: { observed: 'healthy' } });
  await run(900000);
  expect(transport).toHaveBeenCalledTimes(3);
});
