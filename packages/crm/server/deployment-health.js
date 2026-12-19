import { check } from './commercial.js';

export async function deploymentHealth(db, env = process.env, transport = fetch, now = Date.now()) {
  if (env.VERCEL_ENV !== 'production' || !env.CRM_HEALTH_TARGETS) {
    return;
  }

  const targets = JSON.parse(env.CRM_HEALTH_TARGETS);
  check(Array.isArray(targets) && targets.length <= 30);
  const hosts = new Set();
  const projects = new Set();

  for (const { project, host } of targets) {
    check(typeof project === 'string' && /^booking:[a-f0-9]{32}$/.test(project) &&
      typeof host === 'string' && /^[a-z0-9][a-z0-9-]{0,60}[a-z0-9]\.vercel\.app$/.test(host) &&
      !hosts.has(host) && !projects.has(project));
    hosts.add(host);
    projects.add(project);
  }

  const rows = db.collection('opportunities');

  for (let offset = 0; offset < targets.length; offset += 6) {
    await Promise.all(targets.slice(offset, offset + 6).map(async ({ project, host }) => {
      const row = await rows.findOne({ _id: project, outcome: 'client', status: 'confirmed' },
        { projection: { 'project.deployment': 1, 'project.end': 1, 'project.revision': 1 } });
      const p = row?.project;

      if (!p?.deployment || (p.end && p.end <= now) || p.deployment.checked > now - 300000) {
        return;
      }

      let health = 'down';

      try {
        const response = await transport('https://' + host + '/api/health', {
          method: 'HEAD', signal: AbortSignal.timeout(4000), redirect: 'error', cache: 'no-store',
        });

        if (response.status === 204 && response.headers.get('x-build-version') === p.deployment.version) {
          health = 'healthy';
        }
      } catch {
        // A timeout is a failed observation. It never suspends service.
      }

      await rows.updateOne({ _id: project, 'project.revision': p.revision,
        'project.deployment.version': p.deployment.version }, {
        $set: { 'project.deployment.observed': health, 'project.deployment.checked': now },
        ...(p.deployment.observed !== health ? { $inc: { 'project.revision': 1 } } : {}),
      });
    }));
  }
}
