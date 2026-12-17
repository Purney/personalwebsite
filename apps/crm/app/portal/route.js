import { handle } from '../../../portal/app/handlers.js';

export const dynamic = 'force-dynamic';

// Keep the shared deployment closed until the portal pilot is explicitly released.
export async function GET(request) {
  if (process.env.PORTAL_PILOT_ENABLED !== 'true' ||
      process.env.PORTAL_OIDC_ORIGIN !== 'https://www.william-purnell.com' ||
      process.env.VERCEL_ENV !== 'production') {
    return new Response(null, {
      status: 404,
      headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    });
  }

  return handle(request);
}
