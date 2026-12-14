import { calendar } from '@/lib/scheduling/google';
import { configured, matches } from '@/lib/scheduling/security';
import { database, dueJobs } from '@/lib/scheduling/store';
import { processCall } from '@/lib/scheduling/worker';

export const maxDuration = 60;

export async function GET(request) {
  if (!configured() || !matches(request.headers.get('authorization') || '', 'Bearer ' + process.env.CRON_SECRET)) {
    return new Response(null, { status: 401 });
  }

  try {
    const db = await database();
    const jobs = await dueJobs(db);

    if (jobs.length) {
      const google = await calendar();

      await Promise.all(jobs.map(({ id }) => processCall(db, google, id)));
    }

    return Response.json({ checked: jobs.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
