// @vitest-environment node
import { expect, it } from 'vitest';
import { journey, readyJourney } from './journey-fixture.js';
import { day } from './commercial.js';
import { restricted } from './files.js';

it('requires a current deposit, unexpired invite and approved documents', () => {
  const { act, board } = journey();
  expect(act('invite')).toBe(true);
  board.now += day;
  expect(act('activate')).toBe(false);
  expect(act('invite')).toBe(true);
  expect(act('activate')).toBe(true);
  expect(act('folder')).toBe(true);
  expect(act('ready')).toBe(false);
  expect(act('waive0', { reason: ' ' })).toBe(false);
  expect(act('waive0', { reason: 'Alternative register approved' })).toBe(true);
  expect(act('refund-0')).toBe(true);
  expect(act('receive1')).toBe(false);
  const { row } = readyJourney();
  expect(row.deal.ready.target - row.deal.ready.at).toBe(42 * day);
});

it('rejects another parent and inherited or shared access', () => {
  const file = { id: 'abc', trashed: false, parents: ['folder'], permissions: [{ role: 'owner', type: 'user', emailAddress: 'owner' }] };
  expect(restricted(file, 'folder', 'owner')).toBe('abc');
  expect(() => restricted(file, 'wrong', 'owner')).toThrow();
  file.permissions.push({ type: 'anyone' });
  expect(() => restricted(file, 'folder', 'owner')).toThrow();
});
