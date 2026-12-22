import { timingSafeEqual } from 'node:crypto';
import { clientMode, canRedeem } from '../../../../../packages/crm/server/client-area.js';
import { boundedText } from '../../../../../packages/crm/server/recording-review.js';
import { databaseFor } from '../../../../../packages/crm/server/setup.js';
import { recordDatabase } from '../../workspace.js';

let auth;

export async function POST(request) {
  const env = process.env;
  const secret = env.PORTAL_REGISTRATION_SECRET;
  const reply = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
  const provided = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + secret);

  if (!clientMode(env) || env.PORTAL_NATIVE_LIVE === 'enabled' ||
      env.PORTAL_PILOT_ENABLED !== 'false' || !env.PORTAL_CONNECTION_REGISTER ||
      !env.PORTAL_OIDC_CLIENT_ID || !secret || secret.length < 40 || provided.length !== expected.length ||
      !timingSafeEqual(provided, expected)) {
    return reply(404);
  }

  try {
    const email = await boundedText(request.body, 254);
    const now = Date.now();
    const row = await recordDatabase().collection('opportunities').findOne({
      'project.invitation.email': email, 'project.invitation.expires': { $gt: now },
    });
    const invite = row?.project?.invitation?.digest;

    if (!invite || !canRedeem(row, invite, { email, subject: 'registration-check' }, now)) {
      return reply(403);
    }

    auth ??= databaseFor('portal', env).db;
    const attempt = await auth.collection('login_attempts').findOne({
      app: 'portal', audience: env.PORTAL_OIDC_CLIENT_ID, method: 'register', invite,
      issuer: env.PORTAL_OIDC_ISSUER, expiresAt: { $gt: new Date() },
    }, { projection: { _id: 1 } });

    return reply(attempt ? 204 : 403);
  } catch {
    return reply(403);
  }
}
