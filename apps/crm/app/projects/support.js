import { access, cycle, inbound, notice, reserve, serviceAlerts } from '../../../../packages/crm/server/usage.js';
import { check, day, pennies } from '../../../../packages/crm/server/commercial.js';

function tickets({ deal, now, escape, money, action }) {
  const intake = action('ticket', 'Simulate incoming email', ({ subject, id }) =>
    inbound(deal, { subject, id, contacts: [deal.contact], verified: true }, now),
  { subject: ['Fictional subject', 'Issue sheet update'], id: ['Message reference', 'msg-' + (deal.tickets?.length ?? 0)] });

  return intake + (deal.tickets ?? []).map((ticket, index) => {
    function change(state) {
      ticket.status = state;
      ticket.history.push({ at: now, state });
    }

    let control = '';

    if (ticket.status === 'draft' && ticket.tag !== 'Unmatched') {
      control = action('reviewTicket' + index, 'Approve ticket ' + (index + 1), ({ hours }) => {
        check(/^\d{1,4}$/.test(hours));
        ticket.due = Number(hours) ? now + Number(hours) * 3600000 : null;
        change('open');
      }, { hours: ['Hours to agreed deadline · 0 if unset', '0'] });
    } else if (ticket.status === 'open' && ticket.tag === 'New work' && !ticket.authorised) {
      control = ticket.price ? action('authoriseTicket' + index, 'Simulate acceptance · ' + money(ticket.price), () => {
        ticket.authorised = now;
      }) : action('priceTicket' + index, 'Quote extra work', ({ price }) => {
        const amount = pennies(price);
        check(amount > 0);
        ticket.price = amount;
      }, { price: ['Amount (£)', ''] });
    } else if (ticket.status === 'open') {
      control = action('resolveTicket' + index, 'Record resolution', ({ resolution }) => {
        ticket.resolution = resolution;
        change('resolved');
      }, { resolution: ['Resolution', ''] });
    }

    return `<article>${escape(ticket.title)} · ${ticket.tag}<small>${ticket.history.map((event) => event.state).join(' → ')}</small>
      ${control}${escape(ticket.resolution ?? '')}</article>`;
  }).join('');
}

function allowance({ deal, now, action, escape, money }) {
  const { remaining, from } = cycle(deal, now);
  const quote = deal.overage;
  const controls = quote?.from === from
    ? `<p>Overage for ${escape(quote.ref)} · ${money(quote.amount)}. Processing paused.</p>` +
      action('approveExcess', 'Simulate client approval of overage', () => reserve(deal, now, quote.minutes, quote.ref, quote)) +
      action('cancelExcess', 'Withdraw overage', () => {
        deal.overage = null;
      })
    : action('reserve', 'Reserve processing time', ({ minutes, ref }) => reserve(deal, now, Number(minutes), ref),
      { minutes: ['Minutes', ''], ref: ['Issue sheet revision', ''] });

  const entries = (deal.usage ?? []).map((item, i) => {
    let buttons = '';

    if (!item.applied && !item.failed) {
      buttons = action('applySheet' + i, 'Record successful update', () => {
        item.applied = now;
      }) + action('failSheet' + i, 'Flag failed update', () => {
        item.failed = now;
      });
    } else if (!item.rolledBack) {
      buttons = action('undoSheet' + i, 'Record rollback', ({ evidence }) => {
        item.rolledBack = { at: now, evidence };
      }, { evidence: ['Rollback evidence', ''] });
    }

    return `<li>v${item.version} · ${escape(item.ref)} · ${item.minutes} min · ${item.rolledBack ? 'Rolled back' : item.failed ? 'Failed' : item.applied ? 'Applied' : 'Reserved'}${buttons}</li>`;
  });
  return `<h3>Issue sheets · ${remaining} of 120 minutes left</h3>${controls}<ol>${entries.join('')}</ol>`;
}

export function service(ctx) {
  const { deal, now, action } = ctx;

  if (!deal.subscription) {
    return '';
  }

  const mode = access(deal, now);
  const exit = !deal.end ? action('notice', 'Record one month’s notice', () => notice(deal, now))
    : `<p>End ${new Date(deal.end).toISOString()} · Documents expire ${new Date(deal.revokeAt).toISOString()}</p>` +
      (!deal.cancellation ? action('cancelSubscription', 'Simulate Stripe cancellation scheduled', () => {
        deal.cancellation = { confirmed: now, end: deal.end };
      }) : !deal.exported ? action('exported', 'Confirm client export', ({ ref }) => {
        deal.exported = { at: now, ref };
      }, { ref: ['Export reference', ''] }) : now >= deal.end && !deal.ended ? action('end', 'Confirm service ended', () => {
        deal.ended = now;
      }) : now >= deal.revokeAt && !deal.revoked ? action('revoke', 'Confirm session and file grant revocation', () => {
        deal.revoked = now;
      }) : '');

  return `<section><h2>Support · ${mode}</h2><strong>${serviceAlerts(deal, now).join(' · ')}</strong>
    ${mode === 'active' ? tickets(ctx) + allowance(ctx) : ''}
    <h3>Offboarding</h3>${exit}
    ${action('nextDay', 'Advance rehearsal one day', () => {
      ctx.board.now += day;
    })}
    ${action('nextCycle', 'Advance rehearsal 31 days', () => {
      ctx.board.now += 31 * day;
    })}</section>`;
}
