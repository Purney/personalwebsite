// @vitest-environment node
import { expect, it } from 'vitest';
import { activeJourney } from './journey-fixture.js';
import { access, cycle, inbound, serviceAlerts } from './usage.js';
import { day } from './commercial.js';
import { nextMonth } from './billing.js';

it('reserves 85 minutes, pauses excess and resets each cycle without rollover', () => {
  const { board, row, act } = activeJourney();
  expect(act('reserve', { minutes: '85', ref: 'A' })).toBe(true);
  expect(cycle(row.deal, board.now).remaining).toBe(35);
  expect(act('reserve', { minutes: '50', ref: 'B' })).toBe(true);
  expect(row.deal.overage.amount).toBe(1250);
  expect(cycle(row.deal, board.now).remaining).toBe(35);
  expect(act('approveExcess')).toBe(true);
  expect(act('approveExcess')).toBe(false);
  expect(cycle(row.deal, board.now).remaining).toBe(0);
  expect(cycle(row.deal, row.deal.subscription.next).remaining).toBe(120);
  act('failSheet0');
  expect(serviceAlerts(row.deal, board.now)).toContain('Issue sheet update failed');
});

it('deduplicates email and withholds ambiguous content and unapproved new work', () => {
  const { board, act, row } = activeJourney();
  const mail = { id: 'one', subject: 'Add new feature' };
  expect(act('ticket', mail)).toBe(true);
  expect(act('ticket', mail)).toBe(false);
  act('reviewTicket0', { hours: '0' });
  expect(serviceAlerts(row.deal, board.now)).toEqual([]);
  expect(act('resolveTicket0', { resolution: 'test' })).toBe(false);
  inbound(row.deal, { id: 'two', subject: 'Secret', contacts: [] }, board.now);
  expect(JSON.stringify(row.deal.tickets)).not.toContain('Secret');
});

it('enforces one calendar month and exact sixty-day document expiry even before manual reconciliation', () => {
  const { act, board, row } = activeJourney();
  board.now = Date.UTC(2027, 0, 31);
  expect(act('notice')).toBe(true);
  expect(row.deal.end).toBe(Date.UTC(2027, 1, 28));
  expect(access(row.deal, row.deal.end - 1)).toBe('active');
  board.now = row.deal.end;
  expect(act('ticket', { id: 'three', subject: 'urgent' })).toBe(false);
  expect(access(row.deal, board.now + 60 * day - 1)).toBe('documents');
  expect(access(row.deal, board.now + 60 * day)).toBe('closed');
  expect(nextMonth(Date.UTC(2027, 11, 31))).toBe(Date.UTC(2028, 0, 31));
});
