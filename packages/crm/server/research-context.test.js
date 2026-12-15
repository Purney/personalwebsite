// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { combineContext, ownerInput, qualify } from './research-context.js';
import { researchWorkflow } from './research-workflow.js';

it('allows only known drawing choices and uses the difference between current and target time', () => {
  const guest = qualify('detail', {
    kind: 'detail', storage: 'SharePoint or OneDrive', impact: 'We redraw it',
    searches: '24', minutes: '15', target: '7', rate: '45', format: 'Scanned PDF or image',
    file: ['Revision', 'PRIVATE'], folders: ['PRIVATE'], descriptions: ['Nowhere – just codes'],
    sources: [
      { field: 'Revision', locations: ['Issue sheet', 'Other'], other: 'PRIVATE' },
      { field: 'PRIVATE', locations: ['Drawing register'] },
    ],
    notes: 'PRIVATE', budget: 'PRIVATE', authority: 'PRIVATE', descriptionOther: 'PRIVATE',
  });

  expect(guest.facts).toEqual({ need: 'drawings', tools: 'SharePoint or OneDrive', pain: 'We redraw it' });
  expect(guest.capacity.hours).toBeCloseTo(147.2);
  expect(guest.capacity.value).toBeCloseTo(6624);
  expect(guest.prompts).toHaveLength(3);
  expect(JSON.stringify(guest)).not.toMatch(/PRIVATE|Drawing register/);
});

it('keeps funding separate from authority and uses weekly hours for an audit', () => {
  const guest = qualify('audit', {
    kind: 'audit', steps: ['Checking revisions', 'PRIVATE'], tools: ['Excel', 'PRIVATE'],
    funding: 'Budget approved', hours: '12', target: '3.5', otherTools: 'PRIVATE',
  });

  expect(guest.facts).toEqual({ need: 'priorities', pain: 'Checking revisions', tools: 'Excel' });
  expect(guest.capacity).toMatchObject({ hours: 161, value: null });
  expect(JSON.stringify(guest)).not.toContain('PRIVATE');
});

it('uses recovered minutes per run and rejects missing, implausible and mismatched input', () => {
  const raw = {
    kind: 'general', steps: ['Extract information', 'Update CRM'],
    frequency: '30', target: '2', minutes: '10', rate: '25',
  };

  expect(qualify('general', raw).capacity).toMatchObject({ hours: 46, value: 1150 });
  expect(qualify('general', raw).facts.need).toBe('rekeying');
  expect(qualify('audit', raw)).toBeNull();
  expect(qualify('general', { ...raw, target: '11' }).capacity).toBeNull();
  expect(qualify('general', { ...raw, frequency: '1.2' }).capacity).toBeNull();
  expect(qualify('general', { ...raw, minutes: null }).capacity).toBeNull();
  expect(qualify('general', { kind: 'general', steps: ['PRIVATE'] }).facts).toEqual({});
});

it('preserves guest evidence, isolates private text and permits explicit discovery only', async () => {
  const guest = qualify('detail', { kind: 'detail', impact: 'We redraw it' });
  const fields = new URLSearchParams({
    notes: 'PRIVATE', pain: 'OWNER', need: 'priorities', source: 'PRIVATE', checked: 'PRIVATE',
  });
  const owner = ownerInput(fields);
  const { answers, context } = combineContext(guest, owner, '2026-12-15');
  const propose = vi.fn(() => null);
  const build = researchWorkflow({ registry: {}, propose });
  const meeting = { lead: {}, sources: {}, answers };
  const brief = await build(meeting);

  expect(brief.recommendation.offer).toBe('audit');
  expect(context.differences).toEqual(['need', 'pain']);
  expect(brief.facts.pain).toBe('OWNER');
  expect(JSON.stringify(brief)).not.toContain('PRIVATE');
  expect(JSON.stringify(propose.mock.calls)).not.toMatch(/OWNER|PRIVATE/);
  expect(guest.facts.pain).toBe('We redraw it');

  const unknown = await build({ ...meeting, answers: { ...answers, need: 'unknown' } });
  expect(unknown.recommendation.offer).toBe('discovery');
  expect(propose).toHaveBeenCalledTimes(1);
  expect(ownerInput(new URLSearchParams('need=constructor'))).toBeNull();
  expect(ownerInput(new URLSearchParams('notes=a&notes=b'))).toBeNull();
  expect(ownerInput(new URLSearchParams({ notes: 'x'.repeat(501) }))).toBeNull();
});
