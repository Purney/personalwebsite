import { appointments } from '@/lib/booking';
import { bookingPolicy, duration } from './times';

export const owner = process.env.BOOKING_CALENDAR_ID || 'hello@william-purnell.com';
const events = '/calendars/' + encodeURIComponent(owner) + '/events';
const iso = (time) => new Date(time).toISOString();

export async function calendar() {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
    }),
    signal: AbortSignal.timeout(7000),
    cache: 'no-store',
  });
  const token = (await response.json()).access_token;

  if (!response.ok || !token) {
    throw new Error('Calendar authorisation unavailable');
  }

  async function request(path, method = 'GET', data, etag) {
    const result = await fetch('https://www.googleapis.com/calendar/v3' + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        ...(etag ? { 'If-Match': etag } : {}),
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });

    if (method === 'GET' && [404, 410].includes(result.status)) {
      return null;
    }

    if (!result.ok) {
      throw new Error('Calendar request failed ' + result.status);
    }

    return result.status === 204 ? null : result.json();
  }

  return {
    async busy(start = Date.now(), end) {
      const { buffer, horizon } = bookingPolicy(end === undefined ? start : Date.now());
      const result = await request('/freeBusy', 'POST', {
        timeMin: iso(start - buffer),
        timeMax: iso((end ?? start + horizon + duration) + buffer),
        items: [{ id: owner }],
      });
      const entry = result.calendars?.[owner];

      if (!Array.isArray(entry?.busy) || entry.errors?.length) {
        throw new Error('Calendar availability unavailable');
      }

      return entry.busy.map((interval) => {
        const from = Date.parse(interval.start);
        const to = Date.parse(interval.end);

        if (!Number.isFinite(from) || !(to > from)) {
          throw new Error('Invalid calendar interval');
        }

        return [from, to];
      });
    },

    get(id) {
      return request(events + '/' + id);
    },

    write(call, existing) {
      const start = Number(call.starts_at);
      const { name, company, topic, email } = call.guest;
      const details = {
        start: { dateTime: iso(start) },
        end: { dateTime: iso(start + duration) },
      };
      const options = '?conferenceDataVersion=1&sendUpdates=' + (call.quiet ? 'none' : 'all');

      if (existing) {
        return request(events + '/' + call.id + options, 'PATCH', details, existing.etag);
      }

      return request(events + options, 'POST', {
        ...details,
        id: call.id,
        summary: appointments[call.kind].title + ' with William Purnell',
        description: [name, company, topic].filter(Boolean).join('\n'),
        ...(call.quiet ? {} : { attendees: [{ email }] }),
        visibility: 'private',
        guestsCanInviteOthers: false,
        extendedProperties: { private: { websiteCall: call.id } },
        conferenceData: {
          createRequest: { requestId: call.id, conferenceSolutionKey: { type: 'hangoutsMeet' } },
        },
      });
    },

    cancel(event, quiet = false) {
      return request(events + '/' + event.id + '?sendUpdates=' + (quiet ? 'none' : 'all'), 'DELETE', undefined, event.etag);
    },
  };
}
