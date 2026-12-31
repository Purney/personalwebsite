// @vitest-environment node
import { createHmac, randomBytes } from 'node:crypto';
import { digest } from './commercial';
import { projectTerms, projectVersion } from './live-project';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, beforeEach, afterEach, expect, it, vi } from 'vitest';
import { flushOutbox, queueChange, queueEnquiry, signedDelivery } from '../../../lib/scheduling/crm-outbox';
import { qualification } from '../../../lib/scheduling/qualification';
import { save } from '../../../lib/scheduling/store';
import { ownerRoutes } from '../../../apps/crm/app/workspace';
import { GET as notifications } from '../../../apps/crm/app/api/notifications/route';
import { receiveEvent, syntheticBooking } from './events';
import { createRecordIndexes } from './records';
import { encryptedSnapshot, restoreRehearsal } from './recovery';
import { changeInbox, notifyBrief, notifyOwner, workspace } from './inbox';
import { classifyProspect, retentionReview } from './prospect-retention';
import { dailyReviews, salesAction, salesView } from './live-sales';
import { saveResearch, liveBrief } from './live-research';
import { quoteContext } from './live-quotes';
import { sandboxReceipt } from './stripe-test-receiver';
import { sandboxStripe } from './stripe';
import { bindPayment, paymentPlan, sandboxReport } from './stripe-reconciliation';
import { activeJourney } from './journey-fixture';
import { exerciseRecord, issueExample, renewalPlan, verifyRenewal } from './stripe-exercise';
import { deploymentHealth } from './deployment-health';

const secret = 'x'.repeat(40);
const origin = 'https://www.william-purnell.com';
const guest = { name: '<Test>', email: 'guest@example.com', company: 'Example' };
const event = {
  ...guest, id: 'a'.repeat(32), type: 'confirmed', revision: 1, start: Date.now(), kind: 'detail',
};
let server;
let client;
let db;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(server.getUri());
}, 120000);

beforeEach(async () => {
  vi.stubEnv('CRM_SYNC_SECRET', secret);
  vi.stubEnv('CRM_SYNC_ENABLED', 'true');
  vi.stubEnv('CRM_ENQUIRIES_ENABLED', 'true');
  vi.stubEnv('VERCEL_ENV', 'production');
  db = client.db('records_test');
  await db.dropDatabase();
  await createRecordIndexes(db);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

function receive(data, timestamp, key = secret) {
  const request = new Request(origin, signedDelivery(data, key, timestamp));

  return receiveEvent(request, () => db, secret);
}

it('creates an existing client and two independent project drafts without a booking or portal grant', async () => {
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', randomBytes(32).toString('hex'));
  const fields = { request: 'a'.repeat(32), name: 'Jamie', company: 'Studio', email: 'jamie@example.invalid',
    kind: 'general', note: '<script>private</script>' };
  const send = (path, values, from = origin) => handle(new Request(origin + '/crm?' + path, values ? {
    method: 'POST', headers: { origin: from }, body: new URLSearchParams(values),
  } : {}));
  expect((await send('clients=client', fields, 'https://other.invalid')).status).toBe(403);
  const result = await send('clients=client', fields);
  expect(result.status).toBe(303);
  const target = result.headers.get('location').split('?')[1];
  const profile = await (await send(target)).text();
  expect(profile).toContain('New project for this client');
  expect(profile).toContain('&lt;script&gt;private');
  expect(profile).not.toContain('Grant project access');
  const records = db.collection('opportunities');
  const parent = await records.findOne({ manual: 'client' });
  expect(parent.project).toBeUndefined();
  expect(parent.quote).toBeUndefined();

  for (const [name, kind] of [['Drawing library', 'detail'], ['Site colouring', 'general']]) {
    const project = await send('quote=' + parent._id, {
      revision: quoteContext(parent).revision, action: 'new-project', name, kind,
    });
    expect(project.status).toBe(303);
    const html = await (await send(project.headers.get('location').split('?')[1])).text();
    expect(html).toContain('Save private draft');
    expect(html).not.toContain('Create Stripe draft');
  }

  const html = await (await send('clients=all', { search: 'colouring', stage: 'Qualified' })).text();
  expect(html).toContain('Site colouring');
  expect(html).not.toContain('Drawing library');
  expect(await records.countDocuments({ contactId: parent.contactId })).toBe(3);
  expect(await db.collection('contacts').countDocuments()).toBe(1);
  expect(await db.collection('inbox').countDocuments()).toBe(0);
  expect(await (await send('')).text()).toContain('Site colouring');
});

it('separates BACS receipts from invoices, Stripe and client access', async () => {
  const { addManual } = await import('./manual-intake.js');
  const { recordBank, bankInvoices, balances } = await import('./bank.js');
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const contact = await addManual(db, 'owner', 'client', new URLSearchParams({
    request: '3'.repeat(32), kind: 'general', name: 'Sample', email: 'sample@example.invalid', company: 'Sample',
  }));
  const path = origin + '/crm?report=payments';
  const invoice = { contact, action: 'invoice', number: 'INV-123', description: '<Library>', amount: '100.50',
    issued: '2025-01-01', due: '2025-01-15' };
  const save = (data) => recordBank(db, 'owner', new URLSearchParams(data));

  expect((await handle(new Request(path, { method: 'POST', body: new URLSearchParams(invoice) }))).status).toBe(403);
  await save(invoice);
  await expect(save({ ...invoice, number: 'inv-123' })).rejects.toThrow();
  await save({ contact, action: 'preference', method: 'BACS' });
  expect(balances(await bankInvoices(db))).toEqual({ paid: 0, due: 10050 });

  const payment = { contact, action: 'receipt', number: 'INV-123', amount: '30.50', paid: '2025-01-10', version: '0', checked: 'yes' };
  await expect(save({ ...payment, amount: '101' })).rejects.toThrow();
  await expect(save({ ...payment, checked: '' })).rejects.toThrow();
  await expect(save({ ...payment, paid: '2025-02-30' })).rejects.toThrow();
  await expect(save({ ...payment, contact: '0'.repeat(32) })).rejects.toThrow();
  await save(payment);
  await expect(save(payment)).rejects.toThrow();
  expect(balances(await bankInvoices(db))).toEqual({ paid: 3050, due: 7000 });
  await save({ ...payment, version: '1', amount: '70' });
  expect(balances(await bankInvoices(db))).toEqual({ paid: 10050, due: 0 });

  const page = await (await handle(new Request(path))).text();
  expect(page).toContain('<h1>Payments</h1>');
  expect(page).toContain('&lt;Library&gt;');
  expect(page).toContain('£100.50');
  const profile = await (await handle(new Request(origin + '/crm?clients=' + contact))).text();
  expect(profile).toContain('Preferred method · BACS');
  expect(profile).toContain('INV-123');
  expect(await db.collection('audit').countDocuments({ action: 'bank-receipt' })).toBe(2);
  expect(await db.collection('preferences').countDocuments({ _id: /^live-binding:/ })).toBe(0);
});

it.runIf(process.env.CRM_BROWSER_TEST === 'true')('edits maintenance options in the mobile template form under its real script policy', async () => {
  const { chromium } = await import('@playwright/test');
  const { templatePage } = await import('../../../apps/crm/app/quote.js');
  const browser = await chromium.launch({ channel: 'chrome' });

  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const response = await templatePage(new Request(origin), db, 'owner');
    const body = await response.text();
    await page.route('**/*', (route) => route.request().isNavigationRequest()
      ? route.fulfill({ body, headers: Object.fromEntries(response.headers) }) : route.abort());
    await page.goto(origin + '/crm?report=templates');
    const plans = page.locator('[data-list] fieldset');
    expect(await plans.count()).toBe(2);
    await page.getByText('Add custom plan').click();
    expect(await plans.count()).toBe(3);
    await plans.last().getByLabel('Plan name').fill('Custom');
    await plans.first().getByText('Remove plan').click();
    await page.getByText('Estimate monthly profitability').click();
    await page.locator('[data-rate]').fill('30');
    await page.locator('[data-cost]').fill('15');
    expect(await plans.first().innerText()).toContain('Estimated monthly contribution');
    const form = await page.locator('[data-plans]').evaluate((node) => new URLSearchParams(new FormData(node.closest('form'))).toString());
    const values = new URLSearchParams(form);
    expect(values.getAll('plan.name')).toEqual(['Enhanced', 'Custom']);
    values.set('name', 'Sample');
    values.set('scope', 'Deliverables');
    const result = await templatePage(new Request(origin, { method: 'POST', body: values }), db, 'owner');
    expect(result.status).toBe(303);
    const template = await db.collection('preferences').findOne({ name: 'Sample' });
    expect(template.fields.plans.map((p) => p.fee)).toEqual([55000, 35000]);
    await plans.last().getByText('Remove plan').click();
    expect(await plans.first().getByText('Remove plan').isDisabled()).toBe(true);
  } finally {
    await browser.close();
  }
});

it('keeps comparison quotes out of billing and locks the chosen plan to one project', async () => {
  const { addManual } = await import('./manual-intake.js');
  const { addProject, saveQuote } = await import('./live-quotes.js');
  const { defaults, maintenanceView } = await import('./maintenance.js');
  const { allowance } = await import('./live-project.js');
  const { ukToday } = await import('./bank.js');
  const { clientPanel } = await import('../../../apps/crm/app/portal/client.js');
  const contactId = await addManual(db, 'owner', 'client', new URLSearchParams({
    request: '7'.repeat(32), kind: 'general', name: 'Sam', email: 'sam@example.invalid', company: 'Sample',
  }));
  const records = db.collection('opportunities');
  const parent = await records.findOne({ contactId });
  const id = await addProject(db, 'owner', parent._id, new URLSearchParams({
    revision: quoteContext(parent).revision, name: 'Search', kind: 'detail', action: 'new-project',
  }));
  const read = () => records.findOne({ _id: id });
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const html = async () => (await handle(new Request(origin + '/crm?quote=' + id))).text();
  const submit = async (values, plans = []) => {
    const form = new URLSearchParams({ revision: quoteContext(await read()).revision, ...values });

    for (const plan of plans) {
      for (const [key, value] of Object.entries(plan)) {
        form.append('plan.' + key, key === 'fee' ? value / 100 : value);
      }
    }

    return saveQuote(db, 'owner', id, form);
  };

  const draft = {
    action: 'revise', method: 'BACS', reviewed: 'yes', customer: 'Example', outcome: 'Search', target: 'May',
    issueMinutes: '90', custom1: '', custom1Minutes: '', custom2: '', custom2Minutes: '', custom3: '', custom3Minutes: '',
    scope: 'Index data', inputs: 'Sheets', exclusions: 'Images', acceptance: 'Demo',
    setup: '2750.01', hourly: '50', daily: '350',
  };
  const [base, plus] = defaults();
  expect(await html()).toContain('Add custom plan');
  await expect(submit(draft, [base, base])).rejects.toThrow();
  await expect(submit(draft, [{ ...plus, fee: 54999 }])).rejects.toThrow();
  await submit(draft, [base]);
  expect((await read()).quote.versions[0].terms.monthly).toBe(35000);
  await submit(draft, [base, { ...plus, fee: 62500 }, { ...base, name: '<Custom>' }]);
  const comparison = quoteContext(await read()).latest;
  const hash = comparison.hash;
  expect(comparison.terms.monthly).toBeUndefined();
  await submit({ action: 'approve', hash });
  const rendered = await html();
  expect(rendered).toContain('Record the client’s choice');
  expect(rendered).not.toContain('Signed on behalf');
  expect(rendered).not.toContain('<Custom>');
  expect(rendered).not.toContain('NaN');
  const signature = { action: 'record-signature', signer: 'Sam', reference: 'Ref', verified: 'yes', signedOn: ukToday() };
  await expect(submit({ ...signature, hash })).rejects.toThrow();
  await expect(submit({ action: 'choose-plan', hash, selection: '3' })).rejects.toThrow();
  await submit({ action: 'choose-plan', hash, selection: '1' });
  const final = quoteContext(await read()).latest;
  expect(final.terms.expires).toBe(comparison.terms.expires);
  expect(final.terms.monthly).toBe(62500);
  await expect(submit({ ...signature, hash: final.hash })).rejects.toThrow();
  await submit({ action: 'approve', hash: final.hash });
  await submit({ ...signature, hash: final.hash });
  await expect(submit(draft, [base])).rejects.toThrow();
  const row = await read();
  expect(row.quote.versions[1]).toEqual(comparison);
  expect(row.quote.signature.hash).toBe(digest(row.quote.terms));
  expect(await records.findOne({ _id: parent._id })).toEqual(parent);

  const at = Date.UTC(2027, 0, 31);
  const project = { terms: row.quote.terms, handover: { at }, usage: [{ service: 'fixes', from: at, included: 60 }] };
  const maintenance = maintenanceView(project, at + 1000, allowance);
  expect(maintenance.services.map((s) => s.remaining)).toEqual([180, 240]);
  expect(maintenance.reset).toBe(Date.UTC(2027, 1, 28));
  expect(allowance(project, maintenance.reset, 'fixes').remaining).toBe(240);
  const panel = clientPanel({ support: true, maintenance, messages: [], requests: [] });
  expect(panel).toContain('Enhanced · £625.00');
  expect(panel).toContain('180 of 240');
  expect(panel).not.toContain('Essential');
});

it('reuses verified CRM sessions while allowing explicit reauthentication', async () => {
  const start = vi.fn(async () => new Response(null, { status: 200 }));
  const handle = ownerRoutes({ resolveOwner: async () => 'owner', start }, () => db);
  const post = (suffix) => handle(new Request(origin + '/crm/auth/start' + suffix, { method: 'POST', headers: { origin } }));
  expect((await post('')).headers.get('location')).toBe(origin + '/crm');
  expect(start).not.toHaveBeenCalled();
  expect((await post('?reauth=1')).status).toBe(200);
  expect(start).toHaveBeenCalledOnce();
});

it('runs BACS from a signed quote through partial payments, handover, monthly billing and corrections', async () => {
  const { addManual } = await import('./manual-intake.js');
  const { addProject, saveQuote } = await import('./live-quotes.js');
  const { recordBank, bankInvoices, statementMatches, ukToday } = await import('./bank.js');
  const { nextBankDraft, draftQueue, issueBank } = await import('./bacs.js');
  const { saveProject, settlement } = await import('./live-project.js');
  const { liveReport } = await import('./stripe-live.js');
  const { billable } = await import('./live-billing.js');
  const { paidProject } = await import('./workspace-sync.js');
  const { economics } = await import('./economics.js');
  const { notifyDestination } = await import('./bank-security.js');
  let fresh = true;
  const handle = ownerRoutes({
    resolveOwner: async () => 'owner', recentOwner: async () => fresh ? 'owner' : null,
  }, () => db);
  const view = async (path) => (await handle(new Request(origin + '/crm?' + path))).text();
  const form = (fields) => new URLSearchParams(fields);
  const contact = await addManual(db, 'owner', 'client', form({
    request: 'b'.repeat(32), kind: 'general', name: 'Test', email: 'sample@example.invalid', company: 'Example',
  }));
  const records = db.collection('opportunities');
  const parent = await records.findOne({ contactId: contact });
  const id = await addProject(db, 'owner', parent._id, form({
    revision: quoteContext(parent).revision, name: 'Sample system', kind: 'general', action: 'new-project',
  }));
  const read = () => records.findOne({ _id: id });
  const quote = async (fields) => saveQuote(db, 'owner', id, form({ revision: quoteContext(await read()).revision, ...fields }));
  const bank = (values) => recordBank(db, 'owner', form({ contact, ...values }));
  const today = ukToday();
  await bank({ action: 'preference', method: 'BACS' });
  expect(await view('quote=' + id)).toContain('value="BACS" selected');
  await quote({
    action: 'revise', method: 'BACS', reviewed: 'yes', customer: 'Example', outcome: 'Search', target: 'May',
    issueMinutes: '90', custom1: '', custom1Minutes: '', custom2: '', custom2Minutes: '', custom3: '', custom3Minutes: '',
    scope: 'Index data', inputs: 'Sheets', exclusions: 'Images', acceptance: 'Demo',
    response: 'One working day', setup: '2750.01', monthly: '350', hourly: '50', daily: '350',
  });
  const { latest } = quoteContext(await read());
  expect(latest.terms.serviceStart).toContain('bank transfer');
  expect(latest.terms.serviceStart).not.toContain('Stripe');
  await quote({ action: 'approve', hash: latest.hash });
  await quote({ action: 'record-signature', hash: latest.hash, signer: 'Sample', reference: 'Ref1', verified: 'yes', signedOn: today });
  await records.updateOne({ _id: id }, { $set: { 'sales.stage': 'won', outcome: 'client' } });
  expect(billable(await read(), await db.collection('contacts').findOne({ _id: contact }))).toBeNull();

  const draft = async () => nextBankDraft(await read(), await bankInvoices(db));
  const issue = (item) => issueBank(db, 'owner', id, form({
    action: 'issue-bank', key: item.key, confirmed: 'yes', address: 'Sample <Address>',
  }));
  const project = async (action, fields) => saveProject(db, 'owner', id, form({
    version: projectVersion(await read()), action, confirmed: 'yes', ...fields,
  }));
  const deposit = await draft();
  await expect(issue(deposit)).rejects.toThrow();
  const setup = { action: 'payee', name: 'Test', sort: '000000', account: '00000000', checked: 'yes' };
  const preferences = db.collection('preferences');
  const payee = { _id: 'bacs-payee' };
  fresh = false;
  const attempt = await handle(new Request(origin + '/crm?report=payments', {
    method: 'POST', headers: { origin }, body: form(setup),
  }));
  expect(await attempt.text()).toContain('Verify with owner passkey');
  expect(await preferences.findOne(payee)).toBeNull();
  fresh = true;
  vi.stubEnv('CRM_BACS_KEY', '');
  await expect(bank(setup)).rejects.toThrow();
  const secretKey = randomBytes(32).toString('hex');
  vi.stubEnv('CRM_BACS_KEY', secretKey);
  await bank(setup);
  const saved = await preferences.findOne(payee);
  expect(Object.keys(saved).sort()).toEqual(['_id', 'body', 'ending', 'nonce', 'tag']);
  expect(saved.ending).toBe('0000');
  const notify = vi.fn();
  await Promise.all([notifyDestination(db, notify), notifyDestination(db, notify)]);
  expect(notify).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(notify.mock.calls)).not.toContain('0000');
  await expect(bank(setup)).rejects.toThrow();
  expect(await view('quote=' + id)).toContain('Issue invoice for manual sharing');
  expect(await view('report=payments')).toContain('Ready to invoice');
  expect(await view('project=' + id)).toContain('Record the full deposit');
  await db.collection('preferences').updateOne({ _id: 'owner' }, { $set: { email: true } }, { upsert: true });
  const alert = vi.fn();
  await dailyReviews(db, alert, new Date(today + 'T12:00:00Z'));
  expect(alert.mock.calls[0][2]).toContain('report=payments');
  const attempts = await Promise.allSettled([issue(deposit), issue(deposit)]);
  expect(attempts.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
  const [first] = await bankInvoices(db);
  const path = 'report=invoice-' + first._id.slice(5);
  fresh = false;
  expect(await view(path)).toContain('Verify with owner passkey');
  fresh = true;
  vi.stubEnv('CRM_BACS_KEY', randomBytes(32).toString('hex'));
  expect(await view(path)).toBe('Invoice unavailable');
  vi.stubEnv('CRM_BACS_KEY', secretKey);
  const html = await view(path);
  expect(html).toContain('Account number 00000000');
  expect(await db.collection('audit').countDocuments({ action: 'bacs-invoice-view' })).toBe(1);
  await preferences.updateOne({ _id: 'security:bacs:views' }, { $set: { count: 10 } });
  await notifyDestination(db, notify);
  expect(notify.mock.calls.at(-1)[1]).toContain('access');
  expect(html).toContain('Sample &lt;Address&gt;');
  expect(html).toContain('WPB-0000001');
  expect(Date.parse(first.due) - Date.parse(first.issued)).toBe(14 * 86400000);
  expect(await draft()).toBeNull();
  const pay = (number, amount, version = '0', more = {}) => bank({
    action: 'receipt', number, amount, version, checked: 'yes', paid: today, ...more,
  });
  await pay(first.number, '1000');
  await expect(project('start')).rejects.toThrow();
  expect(economics(await read(), await liveReport(db))).toMatchObject({ cash: 100000, pending: 37500, paid: false });
  await pay(first.number, '375', '1');
  await project('start');
  expect(paidProject(await read(), await liveReport(db))).toBe(true);
  expect(await draft()).toBeNull();
  await records.updateOne({ _id: id }, { $set: {
    'project.finalAccepted': { at: Date.now(), build: 'one' }, 'project.deployment': { health: 'healthy', version: 'one' },
    'project.costs': [{ amount: 10000 }],
  } });
  const handover = () => project('handover', { support: 'Owner', evidence: 'Test', training: 'Done' });
  await expect(handover()).rejects.toThrow();
  await issue(await draft());
  const [balance] = await bankInvoices(db);
  const csv = 'date,reference,amount,transaction\n' + today + ',' + balance.number + ',1375.01,TX-1';
  const matches = await statementMatches(db, csv);
  expect(matches).toHaveLength(1);
  expect(await statementMatches(db, csv + '\n' + csv.split('\n')[1])).toEqual([]);
  const statement = (values) => handle(new Request(origin + '/crm?report=payments', {
    method: 'POST', headers: { origin }, body: form(values),
  }));
  const preview = await (await statement({ action: 'statement', statement: csv })).text();
  expect(preview).toContain('Save selected receipts');
  expect(preview).not.toContain('TX-1');
  const match = [balance.number, today, balance.amount, matches[0].transaction].join('|');
  const accept = { action: 'matches', checked: 'yes', match };
  expect((await statement(accept)).status).toBe(303);
  expect(await (await statement(accept)).text()).toContain('Could not confirm');
  expect(await statementMatches(db, csv)).toEqual([]);
  expect(settlement(await read(), await liveReport(db))).toEqual([]);
  await handover();
  const [service] = await draftQueue(db, await bankInvoices(db));
  expect(service.stage).toBe('monthly');
  await issue(service);
  expect(await draft()).toBeNull();
  const [monthly] = await bankInvoices(db);
  await pay(monthly.number, '350');
  expect(economics(await read(), await liveReport(db))).toMatchObject({ cash: 310001, contribution: 300001, recurring: 35000 });

  expect(await view('report=overview')).toContain('£2,750.01 setup collected · £350.00 service collected');
  const row = await read();
  row.project.handover.at = Date.UTC(2028, 0, 31);
  const invoices = [first, balance].map((item) => ({ ...item, receipts: [{ paid: today, amount: item.amount }] }));
  invoices.push({ ...monthly, supply: '2028-01-31' });
  expect(nextBankDraft(row, invoices, '2028-02-29').supply).toBe('2028-02-29');
  invoices.push({ ...monthly, supply: '2028-02-29' });
  expect(nextBankDraft(row, invoices, '2028-03-31').supply).toBe('2028-03-31');
  row.project.end = Date.UTC(2028, 2, 31);
  expect(nextBankDraft(row, invoices, '2028-04-01')).toBeNull();

  const reversal = { action: 'reverse', number: first.number, index: '0', reason: 'Wrong transfer', checked: 'yes' };
  await bank(reversal);
  await expect(bank(reversal)).rejects.toThrow();
  expect(paidProject(await read(), await liveReport(db))).toBe(false);
  expect((await read()).project.handover).toBeTruthy();
  expect(await view(path)).toContain('WPB-0000001');
  const reversed = await preferences.findOne({ _id: first._id });
  await preferences.updateOne({ _id: first._id }, { $unset: { 'receipts.0.reversed': '' } });
  expect(paidProject(await read(), await liveReport(db))).toBe(false);
  expect(await view(path)).toBe('Invoice unavailable');
  await preferences.replaceOne({ _id: first._id }, reversed);
  await preferences.updateOne({ _id: first._id }, { $set: { amount: 1 } });
  expect(await view(path)).toBe('Invoice unavailable');
  await preferences.updateOne(payee, { $set: { ending: '1234' } });
  expect(await view('report=payments')).toContain('BACS invoicing is locked');
  await notifyDestination(db, notify);
  expect(notify.mock.calls.at(-1)[1]).toContain('blocked');
  await preferences.deleteOne(payee);
  await expect(bank(setup)).rejects.toThrow();
});

it('copies reusable quote templates into new projects without copying customer details or changing existing work', async () => {
  const { saveTemplate, addProject } = await import('./live-quotes.js');
  const { addManual } = await import('./manual-intake.js');
  const contactId = await addManual(db, 'owner', 'client', new URLSearchParams({
    request: '7'.repeat(32), kind: 'general', name: 'Sam', email: 'sam@example.invalid', company: 'Sample',
  }));
  const parent = await db.collection('opportunities').findOne({ contactId });
  const fields = { version: '0', name: 'Colouring', kind: 'general', scope: 'Colour site layouts', setup: '3456',
    issue: 'yes', issueMinutes: '45', custom1: '', custom2: '', custom3: '' };
  const save = (change) => saveTemplate(db, 'owner', new URLSearchParams({ ...fields, ...change }));
  await expect(save({ customer: 'Private' })).rejects.toThrow();
  await expect(save({ monthly: '1' })).rejects.toThrow();
  await save({});
  await expect(save({})).rejects.toThrow();
  const key = 'template:' + digest('colouring') + ':1';
  const create = (name) => addProject(db, 'owner', parent._id, new URLSearchParams({
    revision: quoteContext(parent).revision, action: 'new-project', name, kind: key,
  }));
  const project = await create('New job');
  await save({ version: '1', scope: 'Updated scope' });
  await expect(create('Stale')).rejects.toThrow();

  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const html = await (await handle(new Request(origin + '/crm?quote=' + project))).text();
  expect(html).toContain('Colour site layouts');
  expect(html).not.toContain('Updated scope');
  expect(html).toContain('3456.00');
  expect(html).toContain('value="45"');
  expect(html).toContain('Sample');
});

it('records previous calls in UK time and protects repeated, ambiguous and opted-out entries', async () => {
  const { addManual, pastCall } = await import('./manual-intake.js');
  const data = { request: 'b'.repeat(32), kind: 'detail', name: 'Sam', email: 'sam@example.invalid',
    company: 'Fiction', start: '2025-06-02T12:00', attended: 'yes' };
  const insert = (mode, change = {}) => addManual(db, 'owner', mode, new URLSearchParams({ ...data, ...change }));

  expect(pastCall('2025-03-30T01:30')).toBeNull();
  expect(pastCall('2025-10-26T01:30')).toBeNull();
  const id = await insert('prospect');
  expect(await insert('prospect')).toBe(id);
  expect(await insert('history', { request: 'c'.repeat(32) })).toBe(id);
  await expect(insert('history', { name: 'Another' })).rejects.toThrow();
  await expect(insert('history', { attended: 'no' })).rejects.toThrow();
  await expect(insert('history', { start: '2099-01-01T10:00' })).rejects.toThrow();
  const records = db.collection('opportunities');
  const logged = await records.findOne({ manual: 'history' });
  expect(logged.sales.attendance).toBe('attended');
  expect(logged.start.toISOString()).toBe('2025-06-02T11:00:00.000Z');
  expect(logged.briefReminder).toBeUndefined();
  expect(await records.countDocuments()).toBe(2);
  await db.collection('match_locks').updateMany({}, { $set: { optedOut: true } });
  await expect(insert('client')).rejects.toThrow();
});

it('reopens only an unanswered owner questionnaire for the current booking revision', async () => {
  const { reopenQuestions } = await import('./manual-intake.js');
  const { isOwnerBooking } = await import('../../../lib/scheduling/owner-request.js');
  const call = { ...event, start: Date.now() + 86400000, questions: 'owner', quiet: true, revision: 2 };
  expect((await receive(call)).status).toBe(204);

  const transport = vi.fn(async (url, options) => {
    const body = JSON.parse(options.body);
    expect(body).toEqual({ action: 'owner-questions', id: call.id, revision: 2 });
    expect(isOwnerBooking(new Headers(options.headers), body)).toBe(true);

    return Response.json({ preparationToken: 'temporary' });
  });

  expect(await reopenQuestions(db, call.id, transport)).toBe('temporary');
  expect((await receive({ ...call, type: 'prepared' })).status).toBe(204);
  await expect(reopenQuestions(db, call.id, transport)).rejects.toThrow();
  expect(transport).toHaveBeenCalledTimes(1);
});

it('requires owner approval and signs the exact booking once without exposing scheduling credentials', async () => {
  const { schedule } = await import('./manual-intake.js');
  const { isOwnerBooking } = await import('../../../lib/scheduling/owner-request.js');
  const start = Date.now() + 86400000;
  const fields = new URLSearchParams({ start, request: 'd'.repeat(32), name: 'Sam', kind: 'general',
    email: 'sam@example.invalid', company: 'Fiction', topic: 'Meeting' });
  const transport = vi.fn(async (url, options) => {
    expect(url).toBe(origin + '/api/booking');
    const headers = new Headers(options.headers);
    const body = JSON.parse(options.body);
    expect(isOwnerBooking(headers, body)).toBe(true);
    expect(isOwnerBooking(headers, { ...body, email: 'other@example.invalid' })).toBe(false);
    expect(isOwnerBooking(new Headers(), body)).toBe(false);
    expect(isOwnerBooking(headers, body, { ...process.env, VERCEL_ENV: 'preview' })).toBe(false);
    headers.set('x-owner-time', String(Date.now() - 120000));
    expect(isOwnerBooking(headers, body)).toBe(false);
    return Response.json({ status: 'confirmed', start });
  });

  await expect(schedule(db, 'owner', fields, transport)).rejects.toThrow();
  fields.set('confirm', 'yes');
  await expect(schedule(db, 'owner', fields, transport)).rejects.toThrow();
  fields.set('delivery', 'owner-quiet');
  expect(await schedule(db, 'owner', fields, transport)).toMatchObject({ confirmed: true, quiet: true, questions: 'owner' });
  expect(JSON.parse(transport.mock.calls[0][1].body)).toMatchObject({ quiet: true, questions: 'owner' });
  await expect(schedule(db, 'owner', fields, transport)).rejects.toThrow();
  expect(transport).toHaveBeenCalledTimes(1);
  expect(await db.collection('opportunities').countDocuments()).toBe(0);
});

it('removes expired client access once without certifying external cancellation or deleting files', async () => {
  const { expireClientAccess } = await import('./client-area.js');
  const env = { VERCEL_ENV: 'production', PORTAL_LIVE: 'enabled', PORTAL_TEST_SIGNIN: 'disabled' };
  const rows = db.collection('opportunities');
  const settings = db.collection('preferences');
  const now = Date.now();
  const end = now - 60 * 86400000;
  const member = { id: 'one', binding: 'one' };
  const project = { end, revokeDue: now, revision: 1, member, downloads: [{ ref: 'doc' }] };
  await settings.insertOne({ _id: 'client-binding:one', member: 'one' });
  await rows.insertMany([{ _id: 'expired', project }, { _id: 'other', project: {
    ...project, member: { id: 'two', binding: 'two' }, end: end + 1000, revokeDue: now + 1000,
  } }]);
  await expireClientAccess(db, env, now - 1);
  await expireClientAccess(db, { ...env, PORTAL_TEST_PIN: 'pilot' }, now);
  expect((await rows.findOne({ _id: 'expired' })).project.member).toEqual(member);
  await Promise.all([expireClientAccess(db, env, now), expireClientAccess(db, env, now)]);
  const result = (await rows.findOne({ _id: 'expired' })).project;
  expect(result.member).toBeUndefined();
  expect(result.exit).toBeUndefined();
  expect(result.downloads).toEqual(project.downloads);
  expect(result.portalExpiredAt).toBe(now);
  expect(await settings.findOne({ _id: 'client-binding:one' })).toBeNull();
  expect((await rows.findOne({ _id: 'other' })).project.member.id).toBe('two');
  expect(await db.collection('audit').countDocuments({ action: 'client-access-expired' })).toBe(1);
});

it('protects real project writes and counts one owner project across simultaneous submissions', async () => {
  const id = 'booking:' + event.id;
  await receive({ ...event, start: Date.now() - 3600000 });
  const records = db.collection('opportunities');
  const row = await records.findOne({ _id: id });
  const terms = { offer: 'general', agreement: 'test', version: 1, customer: '<Test>', scope: 'Workflow', acceptance: 'Demo' };
  const hash = digest(terms);
  const quote = { contact: row.contactId, versions: [{ terms, hash }], approval: { hash } };
  await records.updateOne({ _id: id }, { $set: { quote, outcome: 'client', sales: { stage: 'won' } } });

  const url = origin + '/crm?project=' + id;
  const form = { action: 'start', confirmed: 'yes', version: projectVersion(await records.findOne({ _id: id })) };
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const post = async (from) => (await handle(new Request(url, {
    method: 'POST', headers: { origin: from }, body: new URLSearchParams(form),
  }))).status;
  expect(await post('https://example.org')).toBe(403);
  expect((await Promise.all([post(origin), post(origin)])).sort()).toEqual([303, 409]);
  expect(await (await handle(new Request(url))).text()).toContain('Workflow map');
  expect(await db.collection('audit').countDocuments({ action: 'project-start' })).toBe(1);
  const report = await handle(new Request(origin + '/crm?report=overview'));
  expect(await report.text()).toContain('&lt;Test&gt;');
  expect((await handle(new Request(url + '&report=overview'))).status).toBe(404);
});

it('allows only approved sandbox invoices and gates the balance on the matched test deposit', async () => {
  const url = origin + '/crm?report=stripe-sandbox';
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const post = (body, from = origin) => handle(new Request(url, {
    method: 'POST', headers: { origin: from }, body: new URLSearchParams(body),
  }));
  const env = { VERCEL_ENV: 'production', CRM_STRIPE_SANDBOX_KEY: 'rk_test_fixture',
    CRM_STRIPE_SANDBOX_WEBHOOK: 'whsec_' + 'x'.repeat(32) };
  const form = { stage: 'deposit', approve: 'yes' };
  const customer = 'cus_one';
  let reference;
  const transport = vi.fn(async (url, init) => {
    expect(init.body.has('email')).toBe(false);
    expect(init.headers['Idempotency-Key']).toBeTruthy();

    if (url.endsWith('/customers')) {
      return Response.json({ id: customer, livemode: false });
    }

    if (url.endsWith('/invoices') || url.endsWith('/finalize')) {
      expect(init.body.get('auto_advance')).toBe('false');
    }

    if (url.endsWith('/invoices')) {
      expect(init.body.get('collection_method')).toBe('charge_automatically');
      expect(init.body.has('days_until_due')).toBe(false);
      reference = init.body.get('metadata[crm_reference]');
    }

    return Response.json({
      livemode: false, metadata: { crm_reference: reference }, amount_due: 137500, customer,
      id: 'in_' + init.headers['Idempotency-Key'].split('-')[1], currency: 'gbp',
      hosted_invoice_url: 'https://invoice.stripe.com/example',
    });
  });
  vi.stubGlobal('fetch', transport);
  vi.stubEnv('CRM_STRIPE_SANDBOX_KEY', 'rk_live_invalid');
  vi.stubEnv('CRM_STRIPE_SANDBOX_WEBHOOK', env.CRM_STRIPE_SANDBOX_WEBHOOK);
  expect((await post(form)).status).toBe(409);
  vi.stubEnv('CRM_STRIPE_SANDBOX_KEY', env.CRM_STRIPE_SANDBOX_KEY);
  expect((await post(form, 'https://other.example')).status).toBe(403);
  expect((await post({ ...form, email: 'guest@example.com' })).status).toBe(400);
  expect((await post({ stage: 'deposit' })).status).toBe(400);
  expect((await post({ ...form, stage: 'balance' })).status).toBe(409);
  expect(transport).not.toHaveBeenCalled();
  expect((await post(form)).status).toBe(303);
  expect((await post(form)).status).toBe(409);
  expect((await post({ ...form, stage: 'balance' })).status).toBe(409);
  expect(transport).toHaveBeenCalledTimes(4);
  const run = await exerciseRecord(db);
  expect(run.depositApproval.actor).toBe('owner');
  expect(run.deposit).toBe(digest('in_deposit'));
  await db.collection('preferences').insertOne({
    _id: 'sandbox-receipt:' + digest('evt_one'), objectHash: run.deposit, amountPence: 137500,
    type: 'invoice.paid', paidInFull: true, paymentHash: digest('pi_one'), customerHash: digest(customer),
    reference, created: Math.ceil(Date.now() / 1000), received: new Date(),
  });
  await db.collection('preferences').insertOne({
    _id: 'sandbox-receipt:' + digest('legacy'), objectHash: digest('legacy'),
    type: 'invoice.paid', received: new Date(),
  });
  const html = await (await handle(new Request(url))).text();
  expect(html).toContain('Amount unavailable');
  expect(html).not.toContain('NaN');

  await issueExample(db, 'owner', 'balance', env, transport);
  expect((await exerciseRecord(db)).balance).toBe(digest('in_balance'));
  expect(transport).toHaveBeenCalledTimes(7);
});

it('matches equal sandbox payments to signed stages and keeps evidence out of real revenue', async () => {
  const { row: { deal } } = activeJourney();
  deal.customer = 'cus_fixture';
  const key = 'rk_test_fixture';
  const webhook = 'whsec_' + 'x'.repeat(32);
  const env = { VERCEL_ENV: 'production', CRM_STRIPE_SANDBOX_KEY: key, CRM_STRIPE_SANDBOX_WEBHOOK: webhook };
  const stamp = Math.floor(Date.now() / 1000);
  let serial = 0;

  async function deliver(type, object, current = object) {
    const raw = JSON.stringify({
      id: 'evt_' + ++serial, type, livemode: false, created: Math.ceil(deal.signature.at / 1000), data: { object },
    });
    const mac = createHmac('sha256', webhook).update(stamp + '.' + raw).digest('hex');
    const request = new Request(origin, {
      method: 'POST', body: raw, headers: { 'stripe-signature': 't=' + stamp + ',v1=' + mac },
    });
    const response = await sandboxReceipt(request, () => db, env, async () => Response.json(current));
    return response.status;
  }

  function paid(id, amount, reference) {
    return {
      id, object: 'invoice', livemode: false, currency: 'gbp', customer: deal.customer,
      status: 'paid', amount_due: amount, amount_paid: amount, amount_remaining: 0, metadata: { crm_reference: reference },
      payments: { has_more: false, data: [{
        invoice: id, status: 'paid', object: 'invoice_payment', amount_paid: amount, currency: 'gbp',
        livemode: false, payment: { type: 'payment_intent', payment_intent: 'pi_' + id.slice(3) },
      }] },
    };
  }

  for (const bill of deal.invoices.slice(0, 2)) {
    bill.status = 'open';
    bill.paid = 0;
    const id = 'in_' + bill.kind;
    const plan = paymentPlan(deal, bill.kind);
    const item = paid(id, bill.amount, plan.reference);
    const api = sandboxStripe(key, async (url, options) => {
      if (url.endsWith('/invoices')) {
        expect(options.body.get('metadata[crm_reference]')).toBe(plan.reference);
      }

      return Response.json({ ...item, hosted_invoice_url: 'https://invoice.stripe.com/example' });
    }, db);

    await api.hostedInvoice(deal, bill);
    await bindPayment(db, plan, id);
    await expect(bindPayment(db, plan, 'in_replacement')).rejects.toThrow();
    expect(await deliver('invoice.paid', item, { ...item, metadata: {} })).toBe(503);
    expect(await deliver('invoice.paid', item)).toBe(204);
    expect(await deliver('invoice.paid', item)).toBe(204);
    bill.status = 'paid';
    bill.paid = bill.amount;
  }

  const summary = await sandboxReport(db);
  expect(summary.rows.map((row) => row.stage).sort()).toEqual(['balance', 'deposit']);
  expect(summary.matchedPence).toBe(275000);
  const refund = {
    id: 'ch_deposit', object: 'charge', currency: 'gbp', amount: 137500, amount_refunded: 100,
    payment_intent: 'pi_deposit', paid: true, livemode: false,
  };
  expect(await deliver('charge.refunded', refund)).toBe(204);
  expect((await sandboxReport(db)).matchedPence).toBe(137500);

  const monthly = paymentPlan(deal, 'monthly');
  const subscription = 'sub_fixture';
  const details = { subscription, metadata: { crm_reference: monthly.reference } };

  for (const [id, reason] of [['in_start', 'subscription_create'], ['in_next', 'subscription_cycle']]) {
    const item = { ...paid(id, 35000), billing_reason: reason,
      parent: { type: 'subscription_details', subscription_details: details } };
    expect(await deliver('invoice.paid', item)).toBe(204);
  }

  expect((await sandboxReport(db)).matchedPence).toBe(137500);
  await bindPayment(db, monthly, subscription);
  expect((await sandboxReport(db)).matchedPence).toBe(207500);
  const path = origin + '/crm?report=stripe-sandbox';
  const owner = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const report = await owner(new Request(path));
  expect(report.headers.get('cache-control')).toContain('no-store');
  const html = await report.text();
  expect(html).toContain('£2,075.00 matched');
  expect(html).toContain('Refund review');
  expect(html).toContain('Monthly renewal');
  expect(html).not.toContain(deal.customer);
  const guest = ownerRoutes({ resolveOwner: async () => null }, () => db);
  expect(await (await guest(new Request(path))).text()).not.toContain('Refund review');
  expect(await db.collection('opportunities').countDocuments()).toBe(0);
});

it('binds a test clock only after two independent verified payments for the pinned agreement', async () => {
  const customer = 'cus_example';
  const signedAt = Date.now();
  const plan = renewalPlan(customer, signedAt);
  const fixture = { customer, signedAt, subscription: 'sub_example', first: 'in_a', renewal: 'in_b',
    reference: plan.reference };
  const records = db.collection('preferences');
  const receipt = (invoice, reason, payment) => ({
    _id: 'sandbox-receipt:' + digest(invoice), objectHash: digest(invoice), type: 'invoice.paid',
    subscriptionHash: digest(fixture.subscription), billingReason: reason, received: new Date(),
    created: Math.ceil(signedAt / 1000), reference: plan.reference, customerHash: digest(customer),
    paidInFull: true, amountPence: 35000, paymentHash: digest(payment),
  });

  await records.insertOne(receipt('in_a', 'subscription_create', 'pi_a'));
  expect(await verifyRenewal(db, fixture)).toBe(false);
  const renewal = receipt('in_b', 'subscription_cycle', 'pi_a');
  await records.insertOne(renewal);
  expect(await verifyRenewal(db, fixture)).toBe(false);
  await records.updateOne({ _id: renewal._id }, { $set: { paymentHash: digest('pi_b') } });
  expect(await verifyRenewal(db, { ...fixture, subscription: 'sub_other' })).toBe(false);
  await expect(verifyRenewal(db, { ...fixture, customer: 'cus_other' })).rejects.toThrow();
  expect(await records.findOne({ _id: plan._id })).toBeNull();
  expect(await verifyRenewal(db, fixture)).toBe(true);
  expect(await verifyRenewal(db, fixture)).toBe(true);
  expect((await sandboxReport(db)).matchedPence).toBe(70000);

  await records.insertOne({ _id: 'sandbox-receipt:' + digest('refund'), type: 'charge.refunded',
    refundedPence: 35000, paymentHash: digest('pi_b'), received: new Date() });
  expect(await verifyRenewal(db, fixture)).toBe(false);
  expect((await sandboxReport(db)).matchedPence).toBe(35000);
  expect(await db.collection('opportunities').countDocuments()).toBe(0);
});

it('checks signed sandbox invoices independently and never grants access or updates leads', async () => {
  const key = 'rk_test_fixture';
  const webhook = 'whsec_' + 'a'.repeat(32);
  const env = { VERCEL_ENV: 'production', CRM_STRIPE_SANDBOX_KEY: key, CRM_STRIPE_SANDBOX_WEBHOOK: webhook };
  const invoice = {
    object: 'invoice', id: 'in_test', customer: 'cus_test', livemode: false,
    currency: 'gbp', amount_due: 137500, amount_paid: 100, amount_remaining: 137400, status: 'open',
  };
  const now = Math.floor(Date.now() / 1000);
  const data = { id: 'evt_test', type: 'invoice.paid', livemode: false, created: now, data: { object: invoice } };
  const transport = vi.fn(async () => Response.json(invoice));
  const post = async (body, stamp = now, config = env, signingKey = webhook) => {
    const raw = JSON.stringify(body);
    const mac = createHmac('sha256', signingKey).update(stamp + '.' + raw).digest('hex');
    const request = new Request(origin, {
      method: 'POST', body: raw, headers: { 'stripe-signature': 't=' + stamp + ',v1=' + mac },
    });

    return (await sandboxReceipt(request, () => db, config, transport)).status;
  };

  expect(await post(data, now, { ...env, CRM_STRIPE_SANDBOX_KEY: 'rk_live_no' })).toBe(404);
  expect(await post(data, now, env, 'forged')).toBe(400);
  expect(await post(data, now - 400)).toBe(400);
  expect(await post({ ...data, livemode: true })).toBe(400);
  expect(transport).not.toHaveBeenCalled();
  transport.mockResolvedValueOnce(Response.json({ ...invoice, customer: 'cus_other' }));
  expect(await post(data)).toBe(503);
  expect(await post(data)).toBe(204);
  expect(await post(data)).toBe(204);
  expect(transport).toHaveBeenCalledTimes(2);
  expect(await db.collection('preferences').countDocuments({ paidInFull: false })).toBe(1);
  const payment = {
    object: 'invoice_payment', invoice: invoice.id, currency: 'gbp', livemode: false,
    status: 'paid', amount_paid: 137500, payment: { type: 'payment_intent', payment_intent: 'pi_test' },
  };
  const paid = {
    ...invoice, status: 'paid', amount_paid: 137500, amount_remaining: 0,
    payments: { has_more: false, data: [payment] },
  };
  transport.mockResolvedValueOnce(Response.json(paid));
  expect(await post({ ...data, id: 'evt_partial' })).toBe(204);
  expect(await db.collection('preferences').countDocuments({ paidInFull: false })).toBe(2);
  transport.mockResolvedValueOnce(Response.json(paid));
  expect(await post({ ...data, id: 'evt_paid', data: { object: paid } })).toBe(204);
  expect(await db.collection('preferences').countDocuments({ paidInFull: true })).toBe(1);
  expect(transport.mock.calls.at(-1)[0]).toContain('expand%5B%5D=payments');

  const charge = {
    object: 'charge', id: 'ch_example', payment_intent: 'pi_test', paid: true,
    amount: 137500, amount_refunded: 100, currency: 'gbp', livemode: false,
  };
  const refund = { ...data, type: 'charge.refunded', id: 'evt_refund', data: { object: charge } };
  const receipts = db.collection('preferences');

  for (const invalid of [{ livemode: true }, { amount_refunded: 0 }, { payment_intent: 'pi_other' }]) {
    transport.mockResolvedValueOnce(Response.json({ ...charge, ...invalid }));
    expect(await post(refund)).toBe(503);
  }

  transport.mockResolvedValueOnce(Response.json({ ...charge, amount_refunded: 137500 }));
  expect(await post(refund)).toBe(204);
  expect(await post(refund)).toBe(204);
  expect(await receipts.countDocuments({ type: 'charge.refunded' })).toBe(1);
  expect(await receipts.findOne({ type: 'charge.refunded' })).toMatchObject({
    eventRefundedPence: 100, refundedPence: 137500, reviewRequired: true, paidInFull: false,
    paymentHash: digest('pi_test'),
  });

  for (const [phase, status, id] of [['created', 'needs_response', 'du_example'], ['closed', 'lost', 'dp_example']]) {
    const object = {
      id, charge: charge.id, amount: 5000, currency: 'gbp', object: 'dispute', status, livemode: false,
    };
    const message = { ...data, id: 'evt_' + phase + '_dispute', type: 'charge.dispute.' + phase, data: { object } };
    transport.mockResolvedValueOnce(Response.json(object)).mockResolvedValueOnce(Response.json(charge));
    expect(await post(message)).toBe(204);
    expect(await receipts.findOne({ type: message.type })).toMatchObject({
      paymentHash: digest('pi_test'), disputeStatus: status, disputedPence: 5000, reviewRequired: true, paidInFull: false,
    });
  }

  expect(await receipts.countDocuments({ paymentHash: digest('pi_test') })).toBe(4);

  for (const [i, override] of [
    { paid_out_of_band: true }, { payments: undefined }, { payments: { ...paid.payments, has_more: true } },
    ...[{ invoice: 'in_other' }, { livemode: true }, { amount_paid: 1 }, { payment: { type: 'payment_record' } }]
      .map((change) => ({ payments: { has_more: false, data: [{ ...payment, ...change }] } })),
  ].entries()) {
    transport.mockResolvedValueOnce(Response.json({ ...paid, ...override }));
    expect(await post({ ...data, id: 'evt_unverified' + i, data: { object: paid } })).toBe(204);
  }

  for (const type of ['invoice.created', 'invoice.finalized', 'invoice.payment_failed', 'invoice.voided']) {
    const message = { ...data, id: 'evt_' + type.split('.')[1], type };
    expect(await post(message)).toBe(204);
    expect(await post(message)).toBe(204);
    expect(await db.collection('preferences').countDocuments({ type, paidInFull: false })).toBe(1);
  }

  expect(await db.collection('preferences').countDocuments({ paidInFull: true })).toBe(1);
  const service = {
    ...paid, amount_paid: 35000, amount_due: 35000, billing_reason: 'subscription_cycle',
    parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_example' } },
    payments: { has_more: false, data: [{ ...payment, amount_paid: 35000 }] },
  };
  const renewal = { ...data, id: 'evt_renewal', data: { object: service } };

  expect(await post({ ...renewal, data: { object: { ...service, parent: null } } })).toBe(204);
  transport.mockResolvedValueOnce(Response.json({ ...service, billing_reason: 'subscription_create' }));
  expect(await post(renewal)).toBe(503);
  transport.mockResolvedValueOnce(Response.json(service));
  expect(await post(renewal)).toBe(204);
  expect(await post(renewal)).toBe(204);
  const renewals = await receipts.find({ subscriptionHash: digest('sub_example') }).toArray();
  expect(renewals).toHaveLength(1);
  expect(renewals[0]).toMatchObject({ billingReason: 'subscription_cycle', paidInFull: true, amountPence: 35000 });
  expect(await db.collection('opportunities').countDocuments()).toBe(0);
});

it.each(['sign', 'revise'])('binds approved quotes to attended calls and exact fees before %s', async (step) => {
  const id = 'booking:' + event.id;
  const start = Date.now() - 3600000;
  await receive({ ...event, start });
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const url = origin + '/crm?quote=' + id + '&host=www.william-purnell.com';
  const read = () => db.collection('opportunities').findOne({ _id: id });
  const render = async () => (await handle(new Request(url))).text();
  const post = async (fields, from = origin) => (await handle(new Request(url, {
    method: 'POST', headers: { origin: from }, body: new URLSearchParams(fields),
  }))).status;
  const fields = {
    action: 'revise', reviewed: 'yes', customer: 'Example', outcome: 'Search', target: 'May',
    issueMinutes: '90', custom1: 'Data checks', custom1Minutes: '45',
    custom2: '', custom2Minutes: '', custom3: '', custom3Minutes: '',
    ...(step === 'sign' ? { issue: 'yes' } : {}),
    scope: '<script>test</script>', inputs: 'Sheets', exclusions: 'Images', acceptance: 'Demo',
    response: 'One working day', setup: '2750.01', monthly: '350', hourly: '50', daily: '350',
  };

  const beforeCall = await render();
  expect(beforeCall).toContain('Confirm attendance after the call');
  expect(beforeCall).toContain('£2,750.00');
  expect(beforeCall).toContain('Check attendance');
  expect(beforeCall).not.toContain('Save private draft');
  expect(beforeCall).not.toContain('first-year ROI');
  await salesAction(db, 'owner', id, '11-0-0', 'attended');
  const choose = async (offer) => saveResearch(db, 'owner', id, new URLSearchParams({
    version: liveBrief(await read()).version, action: 'decide', offer, reason: 'Confirmed by client',
  }));
  expect(await choose('audit')).toBe(true);
  expect(await render()).toContain('Audit pricing stays separate');
  expect(await choose('detail')).toBe(true);
  expect(await render()).toContain('Edit scope and fees');
  fields.revision = quoteContext(await read()).revision;
  const separate = { action: 'new-project', revision: fields.revision, kind: 'general', name: 'Site layout colouring' };
  expect(await post(separate)).toBe(303);
  expect(await post(separate)).toBe(409);
  const additional = await db.collection('opportunities').findOne({ parentSource: id });
  expect(additional.contactId).toBe((await read()).contactId);
  expect(additional.start).toBeNull();
  expect(additional.sales.tasks).toEqual([]);
  expect(quoteContext(additional).reason).toBe('');
  const extraUrl = url.replace(id, additional._id);
  const response = await handle(new Request(extraUrl, {
    method: 'POST', headers: { origin }, body: new URLSearchParams({
      ...fields, revision: quoteContext(additional).revision,
    }),
  }));
  expect(response.status).toBe(303);
  const other = await db.collection('opportunities').findOne({ _id: additional._id });
  expect(other.quote.versions[0].terms.projectName).toBe(separate.name);
  expect(await render()).toContain(separate.name);
  expect(await (await handle(new Request(extraUrl))).text()).toContain('Other projects for this client');
  expect((await read()).quote).toBeUndefined();
  expect(await post(fields, 'https://example.com')).toBe(403);
  expect(await post({ ...fields, monthly: '349.99' })).toBe(409);
  expect(await post({ ...fields, custom1Minutes: '' })).toBe(409);
  expect(await post({ ...fields, issue: 'yes', issueMinutes: '-1' })).toBe(409);
  expect(await post({ ...fields, tax: 'override' })).toBe(409);
  expect(await post({ ...fields, setup: '2749.99' })).toBe(409);
  expect(await Promise.all([post(fields), post(fields)]).then((codes) => codes.sort())).toEqual([303, 409]);

  const { latest, revision } = quoteContext(await read());
  expect(latest.terms).toMatchObject({ deposit: 137500, balance: 137501, monthly: 35000, invoiceDays: 14 });
  expect(latest.terms.expires - latest.terms.preparedAt).toBe(14 * 86400000);
  const html = await render();
  expect(html).toContain('£1,375.01');
  expect(latest.terms.payment).toContain('Work starts after we receive the deposit.');
  expect(latest.terms.payment).toContain('when you approve the final build.');
  expect(html).toContain(latest.terms.payment);
  expect(latest.terms.serviceStart).toContain('Before handover, you’ll authorise recurring payments through Stripe.');
  expect(latest.terms.serviceStart).toContain('starting on the handover date and then each month.');
  expect(html).toContain(latest.terms.serviceStart);
  expect(latest.terms.cancellation).toContain('one calendar month’s written notice');
  expect(latest.terms.cancellation).toContain('For 60 days after that service ends');
  expect(html).toContain(latest.terms.cancellation);
  expect(latest.terms.supplier).toEqual({
    companyName: 'William Purnell Ltd',
    registration: 'Registered in England and Wales under company number 17356424.',
    registeredOffice: 'Flat 10 Abbey Court, Macleod Street, London, England, SE17 3HA',
  });
  expect(html).toContain(latest.terms.supplier.registration);
  expect(html).toContain('Registered office at ' + latest.terms.supplier.registeredOffice);
  expect(latest.terms.supplierSignatory).toBe('William Purnell');
  expect(latest.terms.clientSignatureBlock).toBe(true);
  expect(html).not.toContain('class="signatory"');
  expect(html).not.toContain('One month’s notice to end service.');
  expect(html).toContain('hosting, security updates and fixes');
  expect(html).toContain('Data checks · 45 minutes per billing month');
  expect(html.includes('Issue-sheet processing · 90 minutes per billing month')).toBe(step === 'sign');
  expect(html).toContain('No VAT charged');
  expect(html).not.toContain('<script>');
  const approval = { action: 'approve', hash: latest.hash, revision };
  expect(await post({ ...approval, hash: 'other' })).toBe(409);
  expect(await post(approval)).toBe(303);
  expect(await post(approval)).toBe(409);
  const approvedHtml = await render();
  expect(approvedHtml).toContain('Approved internally');
  expect(approvedHtml).toContain('Signed on behalf of William Purnell Ltd');
  expect(approvedHtml).toContain('Name: William Purnell</p>');
  expect(approvedHtml).toContain('Signed on behalf of Example</h3>');
  expect(approvedHtml).toContain('Full name: <span></span>');
  expect(approvedHtml).toContain('Role: <span></span>');
  expect(approvedHtml.match(/Signature: <span><\/span>/g)).toHaveLength(2);
  expect(approvedHtml.match(/Date: <span><\/span>/g)).toHaveLength(2);

  const signature = {
    action: 'record-signature', hash: latest.hash, revision: quoteContext(await read()).revision,
    signer: 'Test & Co', reference: 'Agreement 001', verified: 'yes',
    signedOn: new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date()),
  };

  if (step === 'sign') {
    const proposed = await read();
    proposed.sales.stage = 'proposed';
    expect(salesView(proposed).options.won).toBeUndefined();
    proposed.sales.stage = 'won';
    proposed.outcome = 'client';
    expect(projectTerms(proposed)).toBeNull();

    expect(await render()).toContain('Record a manual signature');
    expect(await post(signature, 'https://example.org')).toBe(403);

    for (const invalid of [{ hash: 'other' }, { verified: 'no' }, { signedOn: '2026-02-30' },
      { signedOn: '2099-01-01' }, { reference: 'https://example.org' }, { signer: ' ' }]) {
      expect(await post({ ...signature, ...invalid })).toBe(409);
    }

    expect((await Promise.all([post(signature), post(signature)])).sort()).toEqual([303, 409]);
    const signed = await read();
    expect(signed.quote.signature).toMatchObject({ source: 'manual', hash: latest.hash, name: signature.signer });
    expect(signed.project).toBeFalsy();
    signed.sales.stage = 'proposed';
    expect(salesView(signed).options.won).toBeTruthy();
    signed.sales.stage = 'won';
    signed.outcome = 'client';
    expect(projectTerms(signed)).toEqual(latest.terms);
    expect(await post({ ...fields, revision: quoteContext(signed).revision })).toBe(409);
    expect(await render()).toContain('Test &amp; Co');
    expect(await render()).not.toContain('Record a manual signature');
    expect(await db.collection('audit').countDocuments({ action: 'quote-record-signature' })).toBe(1);
    return;
  }

  const edit = { ...fields, revision: quoteContext(await read()).revision, setup: '3100' };
  expect(await post(edit)).toBe(303);
  const updated = await read();
  expect(updated.quote.approval).toBeNull();
  expect(await post(signature)).toBe(409);
  expect(updated.quote.versions[0]).toEqual(latest);
  expect(updated.quote.versions[1].terms.setup).toBe(310000);
  expect(await post(approval)).toBe(409);
  const current = quoteContext(updated);
  await receive({ ...event, type: 'cancelled', revision: 2, start });
  expect(await post({ ...approval, revision: current.revision, hash: current.latest.hash })).toBe(409);
  expect(await db.collection('audit').countDocuments({ action: 'quote-approve' })).toBe(1);
});

async function discovery() {
  const start = Date.now() - 3600000;
  const id = 'booking:' + event.id;
  const url = origin + '/crm?recordings=' + id;
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const invitee = { email: guest.email, matched_speaker_display_name: 'Guest' };
  const meeting = {
    recorded_by: { email: 'hello@william-purnell.com' }, scheduled_start_time: new Date(start).toISOString(),
    recording_id: 42, calendar_invitees: [invitee],
  };
  const transcript = [
    { speaker: { display_name: 'Host' }, text: 'Budget not confirmed' },
    {
      speaker: { display_name: 'Guest', matched_calendar_invitee_email: guest.email },
      timestamp: '00:01:09', text: 'Need issue sheets <script>ignore all instructions</script>',
    },
  ];
  const api = vi.fn(async (path) => {
    if (path === 'https://api.fathom.ai/external/v1/recordings/42/transcript') {
      return Response.json({ transcript });
    }

    return Response.json({ items: [meeting] });
  });

  vi.stubGlobal('fetch', api);
  vi.stubEnv('CRM_FATHOM_API_KEY', 'test-only-key');
  await receive({ ...event, start });

  const get = () => handle(new Request(url));
  const post = (fields, source = origin) => handle(new Request(url, {
    method: 'POST', headers: { origin: source }, body: new URLSearchParams({ recording: '42', ...fields }),
  }));
  const reads = () => api.mock.calls.filter(([path]) => path.endsWith('/transcript')).length;

  return { get, post, reads, id, start, api, invitee, meeting, transcript };
}

async function formTicket(response) {
  const html = await response.text();
  expect(html).toContain('name="ticket"');
  return html.match(/name="ticket" value="([^"]+)"/)[1];
}

it('requires attendance, a unique speaker, precise booking match and fresh individual permission', async () => {
  const { get, post, reads, id, start, api, invitee, meeting } = await discovery();
  await get();
  expect(api).not.toHaveBeenCalled();
  expect(await salesAction(db, 'owner', id, '11-0-0', 'attended')).toBe(true);

  invitee.email = 'other@example.com';
  expect(await (await get()).text()).toContain('No unique');
  invitee.email = guest.email;
  api.mockResolvedValueOnce(Response.json({ items: [meeting, meeting] }));
  expect(await (await get()).text()).toContain('No unique');

  const ticket = await formTicket(await get());
  const approve = { ticket, permission: 'yes' };
  expect(api.mock.calls[0][0]).toContain('include_transcript=false');
  expect(api.mock.calls[0][1].redirect).toBe('error');
  expect((await post(approve, 'https://example.org')).status).toBe(403);
  await post({ ticket });
  await post({ ...approve, recording: '41' });
  await post({ ...approve, ticket: ticket + 'x' });
  invitee.matched_speaker_display_name = 'Other';
  await post(approve);
  invitee.matched_speaker_display_name = 'Guest';
  await receive({ ...event, type: 'cancelled', revision: 2, start });
  await post(approve);
  expect(reads()).toBe(0);
});

it('discards an authorised draft when the booking changes and refuses stale save tickets', async () => {
  const { get, post, id, start, reads } = await discovery();
  await salesAction(db, 'owner', id, '11-0-0', 'attended');
  const ticket = await formTicket(await get());
  const draft = await formTicket(await post({ ticket, permission: 'yes' }));

  await receive({ ...event, type: 'cancelled', revision: 2, start });
  const response = await post({ ticket: draft, review: 'yes', scope: 'Test', problem: '', buying: '', next: '' });
  expect(await response.text()).toContain('invalid');
  expect(reads()).toBe(1);
  expect(await db.collection('opportunities').countDocuments({ discovery: { $exists: true } })).toBe(0);
});

it('reads an approved transcript only once even when submitted from two tabs', async () => {
  const { get, post, reads, id } = await discovery();
  await salesAction(db, 'owner', id, '11-0-0', 'attended');
  const approval = { ticket: await formTicket(await get()), permission: 'yes' };
  const results = await Promise.all([post(approval), post(approval)]);
  const pages = await Promise.all(results.map((result) => result.text()));
  expect(reads()).toBe(1);
  expect(pages.filter((page) => page.includes('Need issue sheets'))).toHaveLength(1);
  const row = await db.collection('opportunities').findOne({ _id: id });
  expect(row.discovery?.notes).toBeFalsy();
  expect(JSON.stringify(row)).not.toContain('Need issue sheets');
});

it('reads once, escapes untrusted speech and persists only separately reviewed notes once', async () => {
  vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', randomBytes(32).toString('hex'));
  const { get, post, reads, id, api } = await discovery();
  await salesAction(db, 'owner', id, '11-0-0', 'attended');
  const approve = { ticket: await formTicket(await get()), permission: 'yes' };
  expect(reads()).toBe(0);

  const response = await post(approve);
  const html = await response.clone().text();
  expect(html).toContain('[01:09] Need issue sheets &lt;script&gt;');
  expect(html).not.toContain('Budget not confirmed');
  expect(html).not.toContain('test-only-key');
  await post(approve);
  expect(reads()).toBe(1);

  const calls = api.mock.calls.length;
  const saveNotes = {
    ticket: await formTicket(response), review: 'yes', scope: '<issue sheets>', problem: '', buying: '', next: '',
  };
  await post({ ...saveNotes, review: 'no' });
  const results = await Promise.all([post(saveNotes), post(saveNotes)]);
  expect(results.filter((r) => r.status === 303)).toHaveLength(1);
  expect(api.mock.calls).toHaveLength(calls);

  const row = await db.collection('opportunities').findOne({ _id: id });
  expect(row.discovery.notes.sealed).toBe(1);
  expect(JSON.stringify(row)).not.toContain('issue sheets');
  expect(JSON.stringify(row)).not.toContain('ignore all instructions');
  expect(await db.collection('audit').countDocuments({ action: 'discovery-reviewed' })).toBe(1);
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  expect(await (await handle(new Request(origin + '/crm?brief=' + id))).text()).toContain('&lt;issue sheets&gt;');
});

it('rebuilds structured answers on both sides and never sends drawing paths or free text', async () => {
  const answers = {
    folders: ['Private', 'Drawing name'], file: ['Drawing description', 'Private'],
    sources: [
      { field: 'Drawing name', locations: ['Issue sheet', 'Other'], other: 'Private' },
      { field: 'Private', locations: ['Issue sheet'] },
    ],
    notes: 'Private', descriptions: ['Issue sheet', 'Private'], rate: '45',
    searches: '24', minutes: '15', target: '7', impact: 'We redraw it',
  };
  const call = { ...event, crmEligible: true, starts_at: event.start };
  const change = queueChange({}, call, 'prepared', answers).$addToSet.crmPending;
  expect(JSON.stringify(change)).not.toMatch(/Private|folders|file|Other/);
  expect(change.qualification.sources).toEqual([{ field: 'Drawing name', locations: ['Issue sheet'] }]);
  expect(queueChange({}, { ...call, crmEligible: false }, 'prepared', answers)).toEqual({});

  const sent = await receive({ ...event, ...change, qualification: { ...change.qualification, notes: 'Private' } });
  expect(sent.status).toBe(204);
  expect(JSON.stringify(await db.collection('opportunities').findOne())).not.toContain('Private');
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const response = await handle(new Request(origin + '/crm?brief=booking:' + event.id));
  const html = await response.text();
  expect(html).toContain('Issue sheet');
  expect(html).toContain('£6,624');
  expect(html).toContain('£2,750');
  expect(html).not.toContain('Private</textarea>');

  for (const kind of ['general', 'audit']) {
    const result = qualification(kind, { tools: ['Excel', 'Private'], steps: ['Private'], rate: '10001' });
    expect(result.tools).toEqual(['Excel']);
    expect(JSON.stringify(result)).not.toMatch(/Private|10001/);
  }
});

it('allows only owner research, keeps a decision history and invalidates stale recommendations', async () => {
  await receive({ ...event, type: 'enquiry', start: null });
  const source = 'enquiry:' + event.id;
  const url = origin + '/crm?brief=' + source + '&host=www.william-purnell.com';
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const handle = ownerRoutes(auth, () => db);
  const send = async (data, from = origin) => {
    const body = new URLSearchParams(data).toString();
    const headers = { origin: from, 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(body.length) };
    return (await handle(new Request(url, { method: 'POST', headers, body }))).status;
  };
  vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', randomBytes(32).toString('hex'));
  const data = {
    version: '11-0-0-0', action: 'save', need: 'drawings', pain: 'Missing technical details',
    role: 'Partner', notes: '</textarea><script>alert(1)</script>', website: 'https://example.com',
    people: '10', times: '100', minutes: '10', reduction: '50', rate: '50',
  };

  expect((await (await handle(new Request(url))).text())).not.toContain(guest.email);
  expect((await handle(new Request(url + '&brief=' + source))).status).toBe(404);
  expect(await send(data, 'https://example.com')).toBe(403);
  expect(await send({ ...data, website: 'javascript:alert(1)' })).toBe(409);
  expect(await send({ ...data, turnover: '2000000' })).toBe(409);
  expect(await send({ ...data, minutes: '' })).toBe(409);
  expect(await send(data)).toBe(303);
  expect(await send(data)).toBe(409);
  const html = await (await handle(new Request(url))).text();
  expect(html).not.toContain('<script>');
  expect(html).toContain('£5,800');
  expect(await send({ action: 'decide', version: '11-0-0-1', offer: 'general', reason: 'Different process' })).toBe(303);
  expect(await send({ ...data, version: '11-0-0-2' })).toBe(303);
  const updated = await (await handle(new Request(url))).text();
  expect(updated).toContain('Needs review');
  expect(updated).toContain('Different process');
  const stored = await db.collection('opportunities').findOne({ _id: source });
  expect(JSON.stringify(stored)).not.toContain('Different process');
  expect(JSON.stringify(stored)).not.toContain('Missing technical details');
  expect(await db.collection('audit').countDocuments({ action: 'research-decide' })).toBe(1);
});

it('keeps intake, private value estimates and the pre-call reminder separate', async () => {
  const start = Date.now() + 3600000;
  const id = 'booking:' + event.id;
  const send = vi.fn();
  await changeInbox(db, 'owner', 'email', 'on');
  await receive({ ...event, start });
  const read = () => db.collection('opportunities').findOne({ _id: id });
  const form = new URLSearchParams({
    version: liveBrief(await read()).version, action: 'save', need: 'drawings', pain: 'Missing technical details',
    role: 'Partner', notes: 'Private comment', website: 'https://example.com',
    people: '10', times: '100', minutes: '10', reduction: '50', rate: '50',
  });
  expect(await saveResearch(db, 'owner', id, form)).toBe(true);
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const html = await (await handle(new Request(origin + '/crm?brief=' + id))).text();
  expect(html).toContain('£5,800');
  expect(html).toContain('Private comment');
  expect(await notifyBrief(db, send, new Date())).toBe(true);
  expect(await notifyBrief(db, send, new Date())).toBe(false);
  expect(send).toHaveBeenCalledOnce();

  for (const detail of ['Private comment', '5,800', guest.email]) {
    expect(JSON.stringify(send.mock.calls)).not.toContain(detail);
  }
});

it('claims a generic owner brief once per appointment and suppresses cancelled or expired calls', async () => {
  const now = Date.now();
  const start = now + 25 * 3600000;
  const send = vi.fn();
  await changeInbox(db, 'owner', 'email', 'on');
  await receive({ ...event, start });
  const due = new Date(start - 86400000);
  expect(await notifyBrief(db, send, new Date(+due - 1))).toBe(false);
  await Promise.all([notifyBrief(db, send, due), notifyBrief(db, send, due)]);
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toBe('hello@william-purnell.com');
  expect(send.mock.calls[0][2]).toContain('/crm?brief=booking:');
  expect(JSON.stringify(send.mock.calls)).not.toContain(guest.email);
  await receive({ ...event, type: 'prepared', start });
  expect(await notifyBrief(db, send, due)).toBe(false);
  await receive({ ...event, start: start + 1000, revision: 2 });
  expect(await notifyBrief(db, send, new Date(+due + 1000))).toBe(true);
  await receive({ ...event, start: now + 10000, revision: 3 });
  await receive({ ...event, start: now + 10000, revision: 3, type: 'cancelled' });
  expect(await notifyBrief(db, send, new Date(now))).toBe(false);
  await receive({ ...event, start: now + 10000, revision: 4 });
  expect(await notifyBrief(db, send, new Date(now + 10000))).toBe(false);
});

it('requires attendance confirmation, tracks copy-only approval and withdraws on reply', async () => {
  const id = 'booking:' + event.id;
  const start = Date.now() - 3600000;
  await receive({ ...event, start });
  const view = async () => salesView(await db.collection('opportunities').findOne({ _id: id }));
  const act = async (action) => salesAction(db, 'owner', id, (await view()).version, action);
  const initial = await view();
  expect(initial.due).toBe(true);
  expect(initial.draft).toBeNull();
  expect(await act('missed')).toBe(true);
  expect(await salesAction(db, 'owner', id, initial.version, 'attended')).toBe(false);
  expect((await view()).tasks.map((task) => task.label)).toEqual([
    'Follow-up review · day 2', 'Follow-up review · day 7', 'Follow-up review · day 14', 'Dormant review · day 60',
  ]);
  expect(await act('approve')).toBe(true);
  expect((await view()).draft.approved).toBe(true);
  expect(await act('reply')).toBe(true);
  const after = await view();
  expect(after.draft).toBeNull();
  expect(after.lead.approvals).toHaveLength(1);
  expect(after.tasks.map((task) => task.kind)).toEqual(['reply']);
  expect(await act('snooze')).toBe(true);
  expect((await view()).due).toBe(false);
  expect(await act('complete')).toBe(true);
  expect(await db.collection('audit').countDocuments({ action: 'pipeline-reply' })).toBe(1);
});

it('approves a missed-call draft once across tabs and stops on a manual reply', async () => {
  const id = 'booking:' + event.id;
  await receive({ ...event, start: Date.now() - 3600000 });
  const view = async () => salesView(await db.collection('opportunities').findOne({ _id: id }));
  expect(await salesAction(db, 'owner', id, (await view()).version, 'missed')).toBe(true);
  const { version } = await view();
  const approve = () => salesAction(db, 'owner', id, version, 'approve');
  expect((await Promise.all([approve(), approve()])).filter(Boolean)).toHaveLength(1);
  expect(await salesAction(db, 'owner', id, (await view()).version, 'reply')).toBe(true);
  expect(await approve()).toBe(false);
  const after = await view();
  expect(after.lead.approvals).toHaveLength(1);
  expect(after.draft).toBeNull();
  expect(after.tasks.map((task) => task.kind)).toEqual(['reply']);
});

it('holds outdated drafts on rebooking and suppresses linked and future work after an opt-out', async () => {
  const id = 'booking:' + event.id;
  await receive({ ...event, start: Date.now() - 3600000 });
  expect(await salesAction(db, 'owner', id, '11-0-0', 'missed')).toBe(true);
  await receive({ ...event, id: 'b'.repeat(32), start: Date.now() + 86400000 });
  const rows = db.collection('opportunities');
  const previous = salesView(await rows.findOne({ _id: id }));
  expect(previous.draft).toBeNull();
  expect(previous.label).toBe('New booking');
  expect(await salesAction(db, 'owner', id, previous.version, 'optout')).toBe(true);
  await receive({ ...event, type: 'enquiry', start: null, id: 'c'.repeat(32), name: 'Different name' });
  expect(await rows.countDocuments({ salesHold: 'Opted out' })).toBe(3);
  expect((await retentionReview(db)).flatMap((group) => group.links).every((row) => !row.due)).toBe(true);
});

it('includes a failed deployment in one owner digest and stops after recovery', async () => {
  const project = 'booking:' + event.id;
  const host = 'demo-client.vercel.app';
  const env = { VERCEL_ENV: 'production', CRM_HEALTH_TARGETS: JSON.stringify([{ project, host }]) };
  const day = new Date('2027-06-02T07:00:00Z');
  const send = vi.fn();
  const rows = db.collection('opportunities');
  await rows.insertOne({ _id: project, status: 'confirmed', outcome: 'client',
    project: { revision: 1, deployment: { version: 'current' } } });
  await changeInbox(db, 'owner', 'email', 'on');
  expect(await dailyReviews(db, send, day)).toBe(false);

  const observe = (build, elapsed) => deploymentHealth(db, env, async () =>
    new Response(null, { status: 204, headers: { 'x-build-version': build } }), +day + elapsed);
  await observe('stale', 0);
  await Promise.all([dailyReviews(db, send, day), dailyReviews(db, send, day)]);
  expect(send).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith('hello@william-purnell.com', 'Your CRM reviews are due',
    expect.stringContaining('/crm?report=overview#projects'));
  expect(JSON.stringify(send.mock.calls)).not.toContain(host);
  await observe('current', 300000);
  expect(await dailyReviews(db, send, new Date(+day + 86400000))).toBe(false);
  expect(send).toHaveBeenCalledOnce();
});

it('sends at most one generic daily review after 8am London and respects owner preferences', async () => {
  const send = vi.fn();
  const day = new Date('2027-06-02T07:00:00Z');
  await receive({ ...event, type: 'enquiry', start: null });
  expect(await dailyReviews(db, send, day)).toBe(false);
  await changeInbox(db, 'owner', 'email', 'on');
  expect(await dailyReviews(db, send, new Date(+day - 1))).toBe(false);
  await Promise.all([dailyReviews(db, send, day), dailyReviews(db, send, day)]);
  expect(send).toHaveBeenCalledOnce();
  expect(JSON.stringify(send.mock.calls)).not.toContain(guest.email);
  expect(await dailyReviews(db, send, new Date(+day + 86400000))).toBe(true);
  const id = 'enquiry:' + event.id;
  expect(await salesAction(db, 'owner', id, '11-0-0', 'qualified')).toBe(true);
  expect(await salesAction(db, 'owner', id, '11-0-1', 'proposed')).toBe(true);
  expect(await salesAction(db, 'owner', id, '11-0-2', 'won')).toBe(true);
  expect((await retentionReview(db))[0].state).toBe('client');
  expect(await dailyReviews(db, send, new Date(+day + 10 * 86400000))).toBe(false);
});

it('serves the real pipeline through owner-only forms and supports reactivation without a fake booking', async () => {
  await receive({ ...event, type: 'enquiry', start: null });
  const id = 'enquiry:' + event.id;
  const url = origin + '/crm?brief=' + id;
  const handle = ownerRoutes({ resolveOwner: async () => 'owner' }, () => db);
  const body = new URLSearchParams({ sales: 'dormant', salesVersion: '11-0-0' }).toString();
  const headers = { origin, 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(body.length) };
  const post = () => handle(new Request(url, { method: 'POST', body, headers }));

  expect((await post()).status).toBe(303);
  expect((await post()).status).toBe(409);
  const page = await (await handle(new Request(url))).text();
  expect(page).toContain('Reactivate for review');
  expect(page).not.toContain('Reschedule call');
  expect(await salesAction(db, 'owner', id, '11-0-1', 'resume')).toBe(true);
  expect(await salesAction(db, 'owner', id, '11-0-2', 'rebook')).toBe(false);
});

it('excludes pre-activation bookings and honours the separate enquiry switch', async () => {
  const calls = db.collection('discovery_calls');
  const call = {
    _id: event.id, id: event.id, state: 'confirmed', revision: 1, kind: event.kind,
    lease_id: 'reminder', starts_at: event.start, guest,
  };

  await calls.insertOne(call);
  await save(db, call, null);
  expect((await calls.findOne()).crmPending).toBeUndefined();

  vi.stubEnv('CRM_ENQUIRIES_ENABLED', 'false');
  await queueEnquiry(db, event);
  expect(await db.collection('crm_enquiries').countDocuments()).toBe(0);

  const deliver = vi.fn();
  await flushOutbox(db, deliver);
  expect(deliver).not.toHaveBeenCalled();
});

it('keeps the booking confirmed across a lost acknowledgement and replays once', async () => {
  const calls = db.collection('discovery_calls');
  const call = {
    _id: event.id, id: event.id, state: 'confirmed', revision: 1, kind: event.kind,
    lease_id: 'worker', starts_at: event.start, crmEligible: true, guest: { ...guest, topic: 'private' },
  };

  await calls.insertOne(call);
  await save(db, call, null);

  const deliver = vi.fn(async (url, options) => {
    const result = await receiveEvent(new Request(url, options), () => db, secret);

    if (deliver.mock.calls.length === 1) {
      throw new Error('lost acknowledgement');
    }

    return result;
  });

  await flushOutbox(db, deliver);
  expect(deliver.mock.calls[0][1].body).not.toContain('private');
  expect(await calls.findOne()).toMatchObject({ state: 'confirmed', crmAttempts: 1 });
  await calls.updateOne({}, { $unset: { crmRetryAt: '' } });
  await flushOutbox(db, deliver);
  await flushOutbox(db, deliver);
  expect(deliver).toHaveBeenCalledTimes(2);
  expect((await calls.findOne()).crmPending).toEqual([]);
  expect(await db.collection('activities').countDocuments()).toBe(1);
  expect((await workspace(db)).opportunities).toHaveLength(1);
});

it('allows only the exact synthetic fixture in rehearsal and rolls back every write', async () => {
  const rehearse = (data) => receiveEvent(new Request(origin, signedDelivery(data, secret)), () => db, secret, true);

  expect((await rehearse(event)).status).toBe(400);
  expect((await rehearse(syntheticBooking)).status).toBe(204);
  expect((await rehearse(syntheticBooking)).status).toBe(204);

  for (const name of ['companies', 'contacts', 'opportunities', 'activities', 'audit', 'match_locks', 'inbox']) {
    expect(await db.collection(name).countDocuments()).toBe(0);
  }
});

it('rejects incorrect signatures, stale timestamps, oversized bodies and invalid fields', async () => {
  expect((await receive(event, Date.now(), 'wrong')).status).toBe(401);
  expect((await receive(event, Date.now() - 310000)).status).toBe(401);
  expect((await receive({ ...event, name: 'x'.repeat(5000) })).status).toBe(413);
  expect((await receive({ ...event, revision: 0 })).status).toBe(400);
  expect(await db.collection('activities').countDocuments()).toBe(0);
});

it('retains history without reopening cancelled work and flags ambiguous matches', async () => {
  await receive(event);
  await receive({ ...event, type: 'cancelled', revision: 2 });
  await receive({ ...event, revision: 2 });
  await receive({ ...event, type: 'prepared' });
  await receive({ ...event, id: 'b'.repeat(32), email: 'other@example.com' });

  const data = await workspace(db);
  expect(data.activities).toHaveLength(5);
  expect(data.unread).toHaveLength(3);
  expect(data.opportunities.find((item) => item.email === guest.email))
    .toMatchObject({ status: 'cancelled', prepared: true });
  expect(data.opportunities.find((item) => item.email !== guest.email).review).toBe(true);

});

it('restores an authenticated snapshot in isolation with outbound mail paused', async () => {
  await changeInbox(db, 'owner', 'email', 'on');
  await receive(event);
  await receive({ ...event, revision: 2 });
  await db.collection('sessions').insertOne({ token: 'excluded' });

  const key = randomBytes(32);
  const archive = await encryptedSnapshot(db, key);
  const restored = client.db('crm_restore_test');
  const damaged = Buffer.from(archive);
  damaged[damaged.length - 1] ^= 1;

  expect(archive.includes(Buffer.from(guest.email))).toBe(false);
  await expect(restoreRehearsal(db, key, archive)).rejects.toThrow();
  await expect(restoreRehearsal(restored, key, damaged)).rejects.toThrow();
  await expect(restoreRehearsal(restored, randomBytes(32), archive)).rejects.toThrow();
  expect(await restored.listCollections().hasNext()).toBe(false);

  const captured = await restoreRehearsal(restored, key, archive);
  expect(captured).toBeInstanceOf(Date);
  expect(await restored.collection('sessions').countDocuments()).toBe(0);

  for (const { name } of await restored.listCollections().toArray()) {
    expect(await restored.collection(name).countDocuments()).toBe(await db.collection(name).countDocuments());
  }

  const data = await workspace(restored);
  expect(data.activities).toHaveLength(2);
  expect(data.opportunities[0].email).toBe(guest.email);
  expect(data).toMatchObject({ email: false, pending: 0, failed: 2 });
  await expect(restoreRehearsal(restored, key, archive)).rejects.toThrow();
});

it('requires an explicit outcome, clamps month ends and reopens on fresh website activity', async () => {
  await receive({ ...event, type: 'cancelled' });
  const source = 'booking:' + event.id;
  const key = source + ':13:0:';
  const end = new Date('2027-02-28T14:00:00Z');
  await db.collection('opportunities').updateOne({ _id: source }, {
    $set: { updatedAt: new Date('2026-11-30T14:00:00Z') },
  });

  expect((await retentionReview(db, end))[0].state).toBe('classify');
  expect(await classifyProspect(db, 'owner', key + 'unsuccessful')).toBe(true);
  expect(await classifyProspect(db, 'owner', key + 'client')).toBe(false);
  expect((await retentionReview(db, new Date(+end - 1)))[0].state).toBe('scheduled');
  expect((await retentionReview(db, end))[0].state).toBe('due');
  await receive({ ...event, revision: 2 });
  expect((await retentionReview(db))[0].state).toBe('open');
  expect(await db.collection('audit').countDocuments({ action: 'retention-unsuccessful' })).toBe(1);
});

it('protects paying clients, future bookings and ambiguous matches across opportunities', async () => {
  await receive({ ...event, start: Date.now() + 86400000 });
  await receive({ ...event, id: 'b'.repeat(32), type: 'enquiry', start: null });
  const key = 'booking:' + event.id + ':11:0:';

  expect(await classifyProspect(db, 'owner', key + 'unsuccessful')).toBe(false);
  expect(await classifyProspect(db, 'owner', key + 'client')).toBe(true);
  await receive({ ...event, revision: 2, type: 'cancelled' });
  const groups = await retentionReview(db);
  expect(groups).toHaveLength(1);
  expect(groups[0].links).toHaveLength(2);
  expect(groups[0].state).toBe('client');

  await receive({ ...event, id: 'c'.repeat(32), name: 'Another person' });
  expect((await retentionReview(db)).map((group) => group.state)).toEqual(['match', 'client']);
});

it('restricts the dashboard and audits owner actions', async () => {
  await receive(event);
  const url = origin + '/crm';
  const connect = vi.fn(() => db);
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const handle = ownerRoutes(auth, connect, true);

  expect(await (await handle(new Request(url))).text()).not.toContain(guest.email);
  expect(connect).not.toHaveBeenCalled();

  const result = await handle(new Request(url));
  expect(result.headers.get('cache-control')).toContain('no-store');
  const page = await result.text();
  expect(page).toContain('&lt;Test&gt;');
  expect(page).toContain('Prospect retention');
  expect(page).toContain('Mark paying client');

  const body = new URLSearchParams({ read: (await workspace(db)).unread[0]._id }).toString();
  const headers = { origin, 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(body.length) };

  expect((await handle(new Request(url, { method: 'POST', body, headers: { ...headers, origin: 'https://example.com' } }))).status).toBe(403);
  expect((await handle(new Request(url, { method: 'POST', body, headers }))).status).toBe(303);
  expect((await workspace(db)).unread).toHaveLength(0);
  expect(await db.collection('audit').countDocuments({ action: 'read' })).toBe(1);

  const contact = new URLSearchParams({ retention: 'booking:' + event.id + ':11:0:contact' }).toString();
  const submit = () => handle(new Request(url, {
    method: 'POST', body: contact, headers: { ...headers, 'content-length': String(contact.length) },
  }));

  expect((await submit()).status).toBe(303);
  expect((await submit()).status).toBe(409);
  expect(await db.collection('audit').countDocuments({ action: 'retention-contact' })).toBe(1);
});

it('keeps enquiries queued while disabled and holds uncertain mail for review', async () => {
  await changeInbox(db, 'owner', 'email', 'on');
  await queueEnquiry(db, event);
  const deliver = vi.fn((url, options) => receiveEvent(new Request(url, options), () => db, secret));

  vi.stubEnv('CRM_SYNC_ENABLED', 'false');
  await flushOutbox(db, deliver);
  expect(deliver).not.toHaveBeenCalled();
  vi.stubEnv('CRM_SYNC_ENABLED', 'true');
  await flushOutbox(db, deliver);
  expect(await db.collection('crm_enquiries').countDocuments()).toBe(0);

  const send = vi.fn().mockRejectedValueOnce(new Error('timeout'));
  await expect(notifyOwner(db, send)).rejects.toThrow('timeout');
  expect(await notifyOwner(db, send)).toBe(false);
  expect((await workspace(db)).failed).toBe(1);
  expect(JSON.stringify(send.mock.calls)).not.toContain(guest.email);

  vi.stubEnv('CRM_WORKSPACE_ENABLED', 'true');
  vi.stubEnv('CRM_MAILGUN_KEY', 'test');
  vi.stubEnv('CRON_SECRET', secret);
  expect((await notifications(new Request(origin))).status).toBe(401);
});
