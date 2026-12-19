// @vitest-environment node
import { expect, it } from 'vitest';
import { architectureAuditOffers } from '../../../data/architectureAuditOffers.js';
import { auditPackages, priceGuide, serviceSplit } from './offers.js';
import { combineContext, ownerInput, qualify } from './research-context.js';

it('shares the value uplift without changing the first-year target or reducing either minimum', () => {
  const guide = priceGuide('detail', null, { value: 46000 });
  const split = serviceSplit(guide.suggested, guide.monthly);
  expect(split).toEqual({ setup: 388400, monthly: 44300 });
  expect(split.setup + 12 * split.monthly).toBe(guide.target);
  expect(serviceSplit(275000, 35000)).toBeNull();
  expect(serviceSplit(695000, undefined)).toBeNull();
});

it('keeps audit fees aligned with the published catalogue, independent of implementation terms', () => {
  expect(auditPackages.map(({ id, name, fee }) => [id, name, fee])).toEqual(
    architectureAuditOffers.map(({ slug, shortName, price }) =>
      [slug, shortName, Number(price.replace(/[£,]/g, '')) * 100])
  );

  for (const item of auditPackages) {
    const owner = ownerInput(new URLSearchParams({ audit: item.id }));
    const guest = qualify('audit', { kind: 'audit', steps: ['Project reporting'] });
    const { answers, context } = combineContext(guest, owner, '2026-12-15');
    const guide = priceGuide('audit', context);

    expect(answers.audit).toBeUndefined();
    expect(guide.minimum).toBe(149500);
    expect(guide.suggested).toBe(item.fee);
    expect(guide.monthly).toBeUndefined();
    expect(guide.alternatives).toHaveLength(2);
  }
});

it('flags too many workflows and keeps unknown prospects unpriced', () => {
  const guest = qualify('audit', {
    kind: 'audit', steps: ['Checking revisions', 'Project reporting', 'Chasing approvals', 'Finding drawings'],
  });
  expect(priceGuide('audit', { guest }).suggested).toBeNull();
  expect(priceGuide('audit', { guest }).alternatives[0]).toMatchObject({
    name: 'Technical Document Search', fee: 275000, monthly: 35000,
  });
  expect(priceGuide('audit', { guest, owner: { audit: 'validation-programme' } }).suggested).toBe(695000);
  expect(priceGuide('discovery')).toBeNull();
  expect(priceGuide('constructor')).toBeNull();
  expect(ownerInput(new URLSearchParams('audit=constructor'))).toBeNull();
});

it('keeps the drawing minimum independent of private text, revenue and the value estimate', () => {
  const context = { owner: { budget: '£50,000', notes: 'Charge £1', price: 1 }, turnover: 99999999 };
  const guide = priceGuide('detail', context, { value: 6624 });

  expect(guide).toMatchObject({ minimum: 275000, suggested: 275000, monthly: 35000, year: 695000 });
  expect(guide.warning).toContain('below');
  expect(priceGuide('detail', context, { value: 100000 }).minimum).toBe(275000);
  expect(priceGuide('detail', context, { value: null }).warning).toContain('hourly cost');
  expect(JSON.stringify(guide)).not.toMatch(/Charge|50,000|99999999/);
});

it.each(['general', 'detail'])('never uses an invalid annual value to increase the %s price', (offer) => {
  for (const value of [null, undefined, -1, Infinity, NaN, '100000', Number.MAX_VALUE]) {
    const guide = priceGuide(offer, {}, { value });

    expect(guide).toMatchObject({
      minimum: 275000, monthly: 35000, suggested: 275000, annual: null, deposit: 137500, balance: 137500,
    });
    expect(guide.warning).toContain('hourly cost');
  }
});

it.each(['general', 'detail'])('counts the first 12 payments within the 20 percent target for %s', (offer) => {
  const calculate = (value) => priceGuide(offer, {}, { value });

  expect(calculate(46000)).toMatchObject({
    annual: 4600000, target: 920000, suggested: 500000, monthly: 35000,
    service: 420000, year: 920000, deposit: 250000, balance: 250000, warning: '',
  });
  expect(calculate(34750)).toMatchObject({ year: 695000, suggested: 275000, warning: '' });
  expect(calculate(34749)).toMatchObject({ year: 695000, suggested: 275000 });
  expect(calculate(34749).warning).toContain('minimum');
  expect(calculate(0)).toMatchObject({ annual: 0, target: 0, year: 695000 });
  expect(calculate(34750.05)).toMatchObject({ deposit: 137500, balance: 137501, suggested: 275001 });
});

it('uses an owner-confirmed setup ceiling only to flag the gap', () => {
  const owner = ownerInput(new URLSearchParams('setupLimit=3500'));
  const guest = qualify('general', { kind: 'general' });
  const { answers, context } = combineContext(guest, owner, '2026-12-15');

  expect(answers.setupLimit).toBeUndefined();
  expect(priceGuide('general', context, { value: 46000 })).toMatchObject({ suggested: 500000, gap: 150000 });
  expect(ownerInput(new URLSearchParams('setupLimit=1e7'))).toBeNull();
  expect(ownerInput(new URLSearchParams('setupLimit=-1'))).toBeNull();
});
