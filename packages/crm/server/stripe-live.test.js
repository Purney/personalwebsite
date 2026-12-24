// @vitest-environment node
import { createHmac, randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { digest, sign } from './commercial';
import { approveBilling, billable, billingView } from './live-billing';
import { liveConfigured, liveReceipt, liveReport } from './stripe-live';
import { sandboxReport } from './stripe-reconciliation';
import { TOTP } from 'otpauth';
import { nativeAuth, nativeIssuer } from './native-auth';
import { activationKey } from './invitations';
import { clientPanel } from '../../../apps/crm/app/portal/client';
import { nextStep } from '../../../apps/crm/app/pipeline';

const env = {
  VERCEL_ENV: 'production', CRM_STRIPE_LIVE_ENABLED: 'true', CRM_STRIPE_LIVE_INVOICES: 'true',
  CRM_STRIPE_LIVE_KEY: 'rk_live_' + 'a'.repeat(30), CRM_STRIPE_LIVE_WEBHOOK: 'whsec_' + 'b'.repeat(30),
  CRM_STRIPE_LIVE_CHECKOUT: 'true',
};
const id = 'booking:' + 'f'.repeat(32);
const person = { _id: 'contact', email: 'test@example.invalid' };
const customer = 'cus_example';
const now = Date.now();
const terms = {
  agreement: digest(['implementation', id]), customer: 'Example Ltd', signing: 'manual', invoiceDays: 14,
  currency: 'gbp', setup: 275000, deposit: 137500, balance: 137500, monthly: 35000, expires: now + 86400000,
};
const hash = digest(terms);
let db;
let client;
let server;
let row;
let api;
let invoices;
let recipient;
let account;
let checkout;
let sequence = 0;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await MongoClient.connect(server.getUri());
  db = client.db('billing_test');
}, 120000);

afterAll(async () => {
  await client?.close();
  await server?.stop();
});

beforeEach(async () => {
  await db.dropDatabase();
  const quote = { id: terms.agreement, contact: person._id, versions: [{ hash, terms }], approval: { hash, at: now } };
  sign(quote, hash, person._id, now);
  quote.signature.source = 'manual';
  row = { _id: id, status: 'confirmed', outcome: 'client', contactId: person._id, sales: { stage: 'won' }, quote };
  await db.collection('opportunities').insertOne(row);
  await db.collection('contacts').insertOne(person);

  invoices = {};
  checkout = null;
  account = { object: 'account', id: 'acct_1P45sgCLXFtDKPdP', charges_enabled: true };
  recipient = { object: 'customer', id: customer, email: person.email, name: terms.customer };
  api = vi.fn(async (url, init) => {
    const path = new URL(url).pathname.slice(4);
    const ok = (data) => Response.json({ ...data, livemode: true });

    if (path === 'account') {
      return Response.json(account);
    }

    if (path === 'customers/' + customer) {
      return ok(recipient);
    }

    if (path.startsWith('prices/')) {
      return ok({ id: path.slice(7), currency: 'gbp', billing_scheme: 'per_unit', active: true,
        unit_amount: path.endsWith('wrong') ? 500 : 35000,
        recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } });
    }

    if (path === 'checkout/sessions') {
      expect(init.body.get('mode')).toBe('subscription');
      const monthly = row.quote.terms.monthly;
      const priceId = init.body.get('line_items[0][price]');

      if (priceId) {
        expect(['price_test', 'price_1UoM68CLXFtDKPdP9qLAXp4e']).toContain(priceId);
        expect(monthly).toBe(35000);
      } else {
        expect(init.body.get('line_items[0][price_data][product]')).toBe('prod_Vq2AsgjeBcTFWQ');
        expect(init.body.get('line_items[0][price_data][unit_amount]')).toBe(String(monthly));
        expect(init.body.get('line_items[0][price_data][currency]')).toBe('gbp');
        expect(init.body.get('line_items[0][price_data][recurring][interval]')).toBe('month');
        expect(init.body.get('expand[0]')).toBe('line_items');
      }

      checkout = { id: 'cs_live_test', object: 'checkout.session', livemode: true, customer, mode: 'subscription',
        client_reference_id: init.body.get('client_reference_id'), amount_total: monthly, currency: 'gbp',
        line_items: { has_more: false, data: [{ quantity: 1, price: {
          id: priceId || 'price_inline', product: 'prod_Vq2AsgjeBcTFWQ', billing_scheme: 'per_unit',
          currency: 'gbp', unit_amount: monthly, recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
        } }] },
        url: 'https://checkout.stripe.com/example', status: 'open', expires_at: Date.now() / 1000 + 100 };
      return ok(checkout);
    }

    if (path === 'checkout/sessions/cs_live_test') {
      return ok(checkout);
    }

    if (path === 'subscriptions/sub_example') {
      return ok({ id: 'sub_example', customer, status: 'active', created: Math.ceil(now / 1000),
        metadata: { crm_reference: checkout?.client_reference_id },
        collection_method: 'charge_automatically', items: { has_more: false, data: [{ quantity: 1,
          price: checkout?.line_items.data[0].price || { id: 'price_test', currency: 'gbp', unit_amount: 35000, recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } } }] } });
    }

    if (path === 'invoices') {
      expect(init.body.get('auto_advance')).toBe('false');
      expect(init.body.get('days_until_due')).toBe('14');
      const key = 'in_' + Object.keys(invoices).length;
      invoices[key] = { id: key, customer, object: 'invoice', livemode: true, created: Math.ceil(now / 1000),
        customer_email: person.email, collection_method: 'send_invoice', auto_advance: false, status: 'draft',
        currency: 'gbp', metadata: { crm_reference: init.body.get('metadata[crm_reference]') } };
      return ok(invoices[key]);
    }

    if (path === 'invoiceitems') {
      const invoice = init.body.get('invoice');
      const amount = Number(init.body.get('amount'));
      Object.assign(invoices[invoice], { total: amount, amount_due: amount });
      return ok({ invoice, amount, currency: 'gbp' });
    }

    if (path === 'charges/ch_test') {
      return ok(charge);
    }

    expect(init.method).toBe('GET');
    expect(path.startsWith('invoices/')).toBe(true);
    return ok(invoices[path.slice(9)]);
  });
});

const charge = { object: 'charge', id: 'ch_test', livemode: true, customer, amount: 137500, amount_refunded: 137500,
  paid: true, currency: 'gbp', payment_intent: 'pi_in1' };

function submit(stage, change = {}) {
  return approveBilling(db, 'owner', id, new URLSearchParams({
    stage, customer, confirm: 'yes', revision: billable(row, person), ...change,
  }), env, api);
}

async function deliver(type, item, eventId = 'evt_' + ++sequence, live = true) {
  const stamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ id: eventId, type, livemode: live, data: { object: item } });
  const mac = createHmac('sha256', env.CRM_STRIPE_LIVE_WEBHOOK).update(stamp + '.' + body).digest('hex');
  const request = new Request('https://example.invalid/api/stripe-live', {
    method: 'POST', body, headers: { 'stripe-signature': 't=' + stamp + ',v1=' + mac },
  });
  return (await liveReceipt(request, () => db, env, api)).status;
}

function pay(invoice) {
  const amount = invoice.total;
  return Object.assign(invoice, {
    status: 'paid', amount_paid: amount, amount_remaining: 0, payments: { has_more: false, data: [{
      object: 'invoice_payment', invoice: invoice.id, status: 'paid', currency: 'gbp', amount_paid: amount,
      livemode: true, payment: { type: 'payment_intent', payment_intent: 'pi_' + invoice.id.replace('in_', 'in') },
    }] },
  });
}

describe('live billing controls with simulated Stripe responses', () => {
  it('requires a separate matched deposit and owner grant before sharing a login across projects', async () => {
    const { grantExisting, clientAccounts, clientView } = await import('./client-area.js');
    const { projectVersion, saveProject } = await import('./live-project.js');
    const { deviceRequest, projectRequest } = await import('../../../apps/crm/app/portal/device/handler.js');
    const records = db.collection('opportunities');
    const origin = 'https://www.william-purnell.com';
    const binding = digest([nativeIssuer, 'returning']);
    const firstId = 'booking:' + 'a'.repeat(32);
    const firstTerms = { ...terms, agreement: digest(['implementation', firstId]), projectName: 'Site layout colouring' };
    const firstHash = digest(firstTerms);
    const login = { id: 'original', binding, email: person.email, hash: firstHash };
    const original = { ...row, _id: firstId,
      quote: { ...row.quote, id: firstTerms.agreement, versions: [{ hash: firstHash, terms: firstTerms }],
        approval: { hash: firstHash }, signature: { hash: firstHash } },
      project: { member: login, terms: firstTerms, hash: firstHash, revision: 1, inputs: [],
        published: [{ section: 'milestones', title: 'Original project only' }] } };
    const form = new URLSearchParams({ action: 'grant-existing', confirmed: 'yes', login: login.id,
      version: projectVersion(row), email: person.email });
    const grant = () => grantExisting(db, 'owner', id, form);
    const services = { records: db, auth: { session: async () => ({ user: { subject: 'returning' }, member: login.id }) } };

    try {
      for (const [name, value] of Object.entries({ ...env, PORTAL_LIVE: 'enabled', PORTAL_NATIVE_LIVE: 'enabled',
        PORTAL_TEST_SIGNIN: 'disabled', PORTAL_TEST_PIN: '', PORTAL_CEDAR_PIN: '', PORTAL_PREVIEW: '' })) {
        vi.stubEnv(name, value);
      }

      await records.insertOne(original);
      await db.collection('preferences').insertOne({ _id: 'client-binding:' + binding, member: login.id });
      await submit('deposit');
      await expect(grant()).rejects.toThrow();
      await deliver('invoice.paid', pay(invoices.in_0));
      await records.updateOne({ _id: original._id }, { $set: { contactId: 'unrelated' } });
      await expect(grant()).rejects.toThrow();
      await records.updateOne({ _id: original._id }, { $set: { contactId: person._id } });
      await grant();
      await expect(grant()).rejects.toThrow();
      const added = await records.findOne({ _id: id });
      const member = added.project.member.id;
      expect(member).not.toBe(login.id);
      const key = digest([member, id]);
      const get = (value) => deviceRequest(new Request(origin + '/portal?project=' + value), services);
      const html = await (await get(key)).text();
      expect(html).toContain('Your projects');
      expect(html).toContain('Site layout colouring');
      expect(html).not.toContain('Original project only');
      expect(await (await get(digest([login.id, original._id]))).text()).toContain('Original project only');
      await expect(get(digest(['foreign', id]))).rejects.toThrow();
      const version = clientView(added, member, Date.now()).version;
      const post = (project) => projectRequest(new Request(origin + '/portal/auth/start', {
        method: 'POST', headers: { origin }, body: new URLSearchParams({ action: 'input', project, version, index: '0', text: 'Test' }),
      }), services);
      await expect(post(digest([login.id, original._id]))).rejects.toThrow();
      expect((await post(key)).status).toBe(303);
      await saveProject(db, 'owner', original._id, new URLSearchParams({
        action: 'suspend-login', member: login.id, version: projectVersion(original), confirmed: 'yes',
      }));
      await expect(get(digest([login.id, original._id]))).rejects.toThrow();
      expect((await get(key)).status).toBe(200);
      await saveProject(db, 'owner', original._id, new URLSearchParams({
        action: 'withdraw', version: projectVersion(await records.findOne({ _id: original._id })), confirmed: 'yes',
      }));
      expect((await clientAccounts(db).identity(nativeIssuer, 'returning'))._id).toBe(member);
      expect((await db.collection('preferences').findOne({ _id: 'client-binding:' + binding })).member).toBe(member);
      await expect(get(digest([login.id, original._id]))).rejects.toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('takes a paid invitation through corrections, publication, a demo and verified recovery', async () => {
    vi.stubEnv('CRM_PRIVATE_FIELDS_KEY', randomBytes(32).toString('hex'));
    const { clientAccounts, clientView, submitClient, issueCode } = await import('./client-area.js');
    const { projectVersion, saveProject } = await import('./live-project.js');
    const records = db.collection('opportunities');
    const read = () => records.findOne({ _id: id });
    const accounts = clientAccounts(db);
    let time = Date.now();
    const send = vi.fn();
    const auth = nativeAuth(db, { key: 'f'.repeat(64), space: 'live', accounts, send, now: () => time });
    await auth.prepare();
    const act = (input, flow) => auth.act(input, flow, '', 'fixture');
    const owner = async (action, values = {}) => saveProject(db, 'owner', id, new URLSearchParams({
      action, version: projectVersion(await read()), ...values,
    }));
    const invite = async (values) => issueCode(db, 'owner', id, new URLSearchParams({
      action: 'invite', delivery: 'email', recipient: person.email, confirm: 'yes',
      version: projectVersion(await read()), ...values,
    }));
    const enrol = async (flow) => {
      const otp = await act({ action: 'otp' }, flow);
      const code = new TOTP({ secret: otp.secret }).generate({ timestamp: time });
      return act({ action: 'confirm', password: 'fictional onboarding test', code }, otp.flow);
    };

    try {
      for (const [name, value] of Object.entries({ ...env, PORTAL_LIVE: 'enabled', PORTAL_NATIVE_LIVE: 'enabled',
        PORTAL_TEST_SIGNIN: 'disabled', PORTAL_TEST_PIN: '', PORTAL_CEDAR_PIN: '', PORTAL_PREVIEW: '',
        PORTAL_MAIL: 'enabled', CRM_MAILGUN_KEY: 'fake' })) {
        vi.stubEnv(name, value);
      }

      await submit('deposit');
      await deliver('invoice.paid', pay(invoices.in_0));
      const first = await invite({ onboard: 'yes' });
      const start = await act({ action: 'setup', link: activationKey(first.code) });
      const original = await enrol(start.flow);
      expect(send).not.toHaveBeenCalled();
      const { member, user } = await auth.session(original.session);
      const view = async () => clientView(await read(), member, time);
      const reply = async (index, text, action = 'input') => new URLSearchParams({
        version: (await view()).version, action, index, text,
      });

      const other = structuredClone(await read());
      other._id = 'booking:' + 'b'.repeat(32);
      other.project.member = { id: 'other', hash, email: 'second@example.invalid',
        binding: digest([nativeIssuer, 'second']) };
      other.project.published = [{ section: 'documents', title: 'Another company only' }];
      await records.insertOne(other);
      expect((await accounts.identity(nativeIssuer, 'second'))._id).toBe('other');
      expect(() => clientView(other, member, time)).toThrow();
      expect(clientPanel(await view())).not.toContain('Another company only');
      const stale = await reply('0', 'First submission');
      await expect(submitClient(db, 'other', stale)).rejects.toThrow();
      await submitClient(db, member, stale);
      expect(JSON.stringify(await read())).not.toContain('First submission');
      expect(nextStep(await read(), await liveReport(db)).action).toBe('Review submissions');
      await owner('rejected', { index: '0', reason: 'Internal review note' });
      expect(clientPanel(await view())).toContain('Update needed');
      expect(clientPanel(await view())).not.toContain('Internal review note');
      await expect(submitClient(db, member, stale)).rejects.toThrow();

      const count = (await view()).requests.length;
      for (let i = 0; i < count; i++) {
        await submitClient(db, member, await reply(String(i), 'Corrected sample ' + i));
      }

      expect(clientPanel(await view())).toContain('Information submitted');
      await expect(owner('ready')).rejects.toThrow();
      for (let i = 0; i < count; i++) {
        await owner('approved', { index: String(i) });
      }

      await owner('ready');
      await owner('portal-add', { section: 'milestones', title: 'Implementation scheduled' });
      expect(clientPanel(await view())).not.toContain('Implementation scheduled');
      await owner('publish', { confirmed: 'yes' });
      expect(clientPanel(await view())).toContain('Implementation scheduled');
      expect((await records.findOne({ _id: other._id })).project).toEqual(other.project);
      await owner('demo', { title: 'First demo', build: 'one', decision: 'Review' });
      const demo = (await read()).project.milestones.at(-1);
      await owner('share-demo', { hash: demo.hash, confirmed: 'yes' });
      await submitClient(db, member, await reply(demo.hash, 'Request changes', 'decision'));
      expect(clientPanel(await view())).toContain('Decision received');

      await owner('suspend-login', { member, confirmed: 'yes' });
      await expect(auth.session(original.session)).rejects.toThrow();
      await expect(invite({ recovery: member })).rejects.toThrow();
      time += 6 * 60000;
      const replacement = await invite({ recovery: member, callback: 'yes' });
      const recovery = await act({ action: 'setup', link: activationKey(replacement.code) });
      expect(recovery.verify).toBe(true);
      await expect(act({ action: 'otp' }, recovery.flow)).rejects.toThrow();
      const code = send.mock.calls[0][2].match(/[0-9]{8}/)[0];
      const verified = await act({ action: 'verify', code }, recovery.flow);
      const restored = await enrol(verified.flow);
      expect((await auth.session(restored.session)).member).toBe(member);
      expect(await accounts.identity(nativeIssuer, user.subject)).toBeNull();
      await expect(auth.session(original.session)).rejects.toThrow();
      expect((await accounts.identity(nativeIssuer, 'second'))._id).toBe('other');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('rechecks a matched deposit and invalidates replaced, consumed and withdrawn grants', async () => {
    const { canRedeem, clientAccounts, issueCode } = await import('./client-area.js');
    const { invitationDigest } = await import('./invitations.js');
    const { projectVersion, saveProject } = await import('./live-project.js');
    const records = db.collection('opportunities');
    const read = () => records.findOne({ _id: id });
    const accounts = clientAccounts(db);
    const verified = { issuer: 'https://test.invalid/', subject: 'one', email: person.email };
    const invite = async () => issueCode(db, 'owner', id, new URLSearchParams({
      action: 'invite', version: projectVersion(await read()), confirm: 'yes',
    }));

    try {
      for (const [name, value] of Object.entries({ ...env, PORTAL_LIVE: 'enabled', PORTAL_TEST_SIGNIN: 'disabled',
        PORTAL_TEST_PIN: '', PORTAL_CEDAR_PIN: '' })) {
        vi.stubEnv(name, value);
      }

      await submit('deposit');
      await records.updateOne({ _id: id }, { $set: { project: { hash, terms, revision: 1, inputs: [] } } });
      await expect(invite()).rejects.toThrow();
      await deliver('invoice.paid', pay(invoices.in_0));
      const first = await invite();
      const second = await invite();
      const token = invitationDigest(second.code);
      const pending = await read();
      const expiry = pending.project.invitation.expires;
      expect(canRedeem(pending, token, verified, expiry - 1)).toBe(true);
      expect(canRedeem(pending, token, verified, expiry)).toBe(false);
      expect(JSON.stringify(await read())).not.toContain(second.code);
      await expect(accounts.redeem(invitationDigest(first.code), verified)).rejects.toThrow();
      await expect(accounts.redeem(token, { ...verified, email: 'wrong@example.invalid' })).rejects.toThrow();
      const redeem = () => accounts.redeem(token, verified);
      const results = await Promise.allSettled([redeem(), redeem()]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const resolve = () => accounts.identity(verified.issuer, verified.subject);
      const original = await resolve();
      expect(original.active).toBe(true);
      await saveProject(db, 'owner', id, new URLSearchParams({
        action: 'withdraw', confirmed: 'yes', version: projectVersion(await read()),
      }));
      expect(await resolve()).toBeNull();
      const replacement = await invite();
      await accounts.redeem(invitationDigest(replacement.code), verified);
      expect((await resolve())._id).not.toBe(original._id);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('sends only approved invitations and isolates a revocable reader from private activity', async () => {
    const { clientAccounts, clientChange, clientView, issueCode } = await import('./client-area.js');
    const { sendInvitation, remindInvitations } = await import('./client-mail.js');
    const { invitationDigest } = await import('./invitations.js');
    const { projectVersion, saveProject } = await import('./live-project.js');
    const { management } = await import('../../../apps/crm/app/client-management.js');
    const records = db.collection('opportunities');
    const read = () => records.findOne({ _id: id });
    const fields = async (extra) => new URLSearchParams({
      action: 'invite', version: projectVersion(await read()), confirm: 'yes', ...extra,
    });
    const send = vi.fn();
    const accounts = clientAccounts(db);
    const issuer = 'https://test.invalid/';
    const reader = 'reader@example.invalid';

    try {
      for (const [name, value] of Object.entries({ ...env, PORTAL_LIVE: 'enabled', PORTAL_TEST_SIGNIN: 'disabled',
        PORTAL_TEST_PIN: '', PORTAL_CEDAR_PIN: '', PORTAL_MAIL: 'disabled', CRM_MAILGUN_KEY: 'fake' })) {
        vi.stubEnv(name, value);
      }

      await submit('deposit');
      await deliver('invoice.paid', pay(invoices.in_0));
      const emailForm = await fields({ delivery: 'email', reminder: 'yes', onboard: 'yes', recipient: person.email });
      await expect(sendInvitation(db, 'owner', id, emailForm, send)).rejects.toThrow();
      expect(send).not.toHaveBeenCalled();
      vi.stubEnv('PORTAL_MAIL', 'enabled');
      await expect(sendInvitation(db, 'owner', id, await fields({
        onboard: 'yes', delivery: 'email', recipient: 'wrong@example.invalid',
      }), send)).rejects.toThrow();
      expect((await read()).project).toBeUndefined();
      expect(await sendInvitation(db, 'owner', id, emailForm, send)).toBe(true);
      expect((await read()).project.inputs.length).toBeGreaterThan(0);
      const code = send.mock.calls[0][2].match(/^([a-zA-Z0-9_-]{22})$/m)[1];
      expect(send.mock.calls[0][0]).toBe(person.email);
      expect(JSON.stringify(await read())).not.toContain(code);
      const link = send.mock.calls[0][3].match(/portal#join=([a-f0-9]{64})"/)[1];
      expect(send.mock.calls[0][2]).toContain('#join=' + link);
      expect(JSON.stringify(await read())).not.toContain(link);
      expect(await accounts.resolveLink(invitationDigest(link))).toEqual({
        name: person.email, grant: invitationDigest(code), direct: true,
      });
      const later = Date.now() + 13 * 3600000;
      await Promise.all([remindInvitations(db, send, later), remindInvitations(db, send, later)]);
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][2]).not.toContain(code);
      expect(send.mock.calls[1][3]).toContain('expires soon');
      expect(send.mock.calls[1][3]).not.toContain(code);
      await accounts.redeem(invitationDigest(code), { issuer, subject: 'primary', email: person.email });
      await expect(accounts.resolveLink(invitationDigest(link))).rejects.toThrow();
      const primary = (await read()).project.member;
      await records.updateOne({ _id: id }, { $set: {
        'project.published': [{ section: 'milestones', title: 'Shared' }],
        'project.downloads': [{ member: primary.id, label: 'Private' }],
        'project.tickets': [{ client: primary.id, title: 'Private' }],
      } });
      const second = await issueCode(db, 'owner', id, await fields({ reader }));
      await accounts.redeem(invitationDigest(second.code), { issuer, subject: 'second', email: reader });
      const user = await accounts.identity(issuer, 'second');
      await accounts.recordLogin(user._id, 'google');
      const current = await read();
      const view = clientView(current, user._id, Date.now());
      expect(view.reader).toBe(true);
      expect(JSON.stringify(view)).not.toContain('Private');
      expect(view.milestones[0].title).toBe('Shared');
      expect(() => clientChange(current, user._id, new URLSearchParams(), Date.now())).toThrow();
      expect(await management(current, db, () => '')).toContain('Reader · ' + reader);
      await saveProject(db, 'owner', id, new URLSearchParams({
        action: 'remove-reader', member: user._id, confirmed: 'yes', version: projectVersion(current),
      }));
      expect(await accounts.identity(issuer, 'second')).toBeNull();
      expect((await accounts.identity(issuer, 'primary'))._id).toBe(primary.id);

      vi.stubEnv('PORTAL_NATIVE_LIVE', 'enabled');
      await saveProject(db, 'owner', id, new URLSearchParams({
        action: 'suspend-login', member: primary.id, confirmed: 'yes', version: projectVersion(await read()),
      }));
      expect(await accounts.identity(issuer, 'primary')).toBeNull();
      const suspended = await read();
      expect(() => clientView(suspended, primary.id, Date.now())).toThrow();
      await expect(issueCode(db, 'owner', id, await fields({ recovery: primary.id }))).rejects.toThrow();
      const replacement = await issueCode(db, 'owner', id, await fields({
        recovery: primary.id, callback: 'yes', delivery: 'email', recipient: person.email,
      }));
      expect((await accounts.resolveLink(invitationDigest(activationKey(replacement.code)))).direct).toBe(false);
      const grant = invitationDigest(replacement.code);
      expect(await accounts.invited(grant, reader)).toBe(false);
      expect(await accounts.invited(grant, person.email)).toBe(true);
      const native = 'https://www.william-purnell.com/portal/device';
      await accounts.redeem(grant, { issuer: native, subject: 'new', email: person.email });
      expect(await accounts.identity(issuer, 'primary')).toBeNull();
      expect((await accounts.identity(native, 'new'))._id).toBe(primary.id);
      expect(await accounts.invited(grant, person.email)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('rejects preview, sandbox secrets, forged deliveries and wrong account or recipient', async () => {
    expect(liveConfigured({ ...env, VERCEL_ENV: 'preview' })).toBe(false);
    expect(liveConfigured({ ...env, CRM_STRIPE_LIVE_KEY: 'rk_test_example' })).toBe(false);
    expect(liveConfigured({ ...env, CRM_STRIPE_SANDBOX_WEBHOOK: env.CRM_STRIPE_LIVE_WEBHOOK })).toBe(false);
    expect((await liveReceipt(new Request('https://example.invalid'), () => db, env, api)).status).toBe(400);
    expect(await deliver('charge.refunded', charge, 'evt_wrong', false)).toBe(400);
    await expect(submit('balance')).rejects.toThrow();
    await expect(submit('deposit', { revision: 'old' })).rejects.toThrow();
    await expect(submit('deposit', { amount: '1' })).rejects.toThrow();
    expect(api).not.toHaveBeenCalled();
    recipient.email = 'other@example.invalid';
    await expect(submit('deposit')).rejects.toThrow();
    recipient.email = person.email;
    account.id = 'acct_wrong';
    await expect(submit('deposit')).rejects.toThrow();
    expect(api.mock.calls.every(([, init]) => init.method === 'GET')).toBe(true);
  });

  it('requires separate approval, deduplicates deliveries and holds a refunded balance', async () => {
    await submit('deposit');
    await expect(submit('deposit')).rejects.toThrow();
    const paid = pay(invoices.in_0);
    expect(await deliver('invoice.paid', paid, 'evt_first')).toBe(204);
    expect(await deliver('invoice.paid', paid, 'evt_first')).toBe(204);
    expect((await liveReport(db)).matchedPence).toBe(137500);
    await expect(submit('balance')).rejects.toThrow();
    row.project = { hash, terms, revision: 1, finalAccepted: { at: now } };
    await db.collection('opportunities').replaceOne({ _id: id }, row);
    await submit('balance');
    expect(await deliver('charge.refunded', charge)).toBe(204);
    expect(await deliver('invoice.paid', pay(invoices.in_1))).toBe(204);
    const report = await liveReport(db);
    expect(report.rows).toHaveLength(2);
    expect(report.rows.some((entry) => entry.state === 'Refund review')).toBe(true);
    expect(report.matchedPence).toBe(137500);
    expect((await sandboxReport(db)).rows).toHaveLength(0);
    expect(await db.collection('audit').countDocuments()).toBe(4);
    expect(await db.collection('opportunities').findOne({ _id: id })).toEqual(row);
  });

  it.each([35000, 48750])('uses the signed fee of %i pence and reconciles the first invoice once', async (monthly) => {
    const signed = { ...terms, monthly };
    const fingerprint = digest(signed);
    const quote = { id: terms.agreement, contact: person._id, versions: [{ hash: fingerprint, terms: signed }],
      approval: { hash: fingerprint, at: now } };
    sign(quote, fingerprint, person._id, now);
    quote.signature.source = 'manual';
    row.quote = quote;
    await db.collection('opportunities').replaceOne({ _id: id }, row);

    await submit('deposit');
    await deliver('invoice.paid', pay(invoices.in_0));
    row.project = { hash: fingerprint, terms: signed, revision: 1, finalAccepted: { at: now } };
    await db.collection('opportunities').replaceOne({ _id: id }, row);
    await submit('balance');
    await deliver('invoice.paid', pay(invoices.in_1));
    await expect(submit('monthly', { subscription: 'price_wrong' })).rejects.toThrow();
    expect(checkout).toBeNull();
    await expect(submit('monthly', { subscription: 'signed', amount: '1' })).rejects.toThrow();
    await expect(submit('monthly', { subscription: 'signed', confirm: 'no' })).rejects.toThrow();
    expect(checkout).toBeNull();
    await submit('monthly', { subscription: 'signed' });
    expect((await billingView(db, row, person, env, api)).link).toBe(checkout.url);
    expect(await deliver('checkout.session.completed', checkout)).toBe(503);

    Object.assign(checkout, { status: 'complete', subscription: 'sub_example', invoice: 'in_first', payment_status: 'paid' });
    invoices.in_first = pay({ ...invoices.in_1, id: 'in_first', amount_due: monthly, total: monthly,
      collection_method: 'charge_automatically', billing_reason: 'subscription_create',
      parent: { subscription_details: { subscription: 'sub_example' } } });
    expect(await deliver('checkout.session.completed', checkout)).toBe(204);
    expect(await deliver('checkout.session.completed', checkout)).toBe(204);
    expect(await deliver('invoice.paid', invoices.in_first)).toBe(204);
    expect((await liveReport(db)).matchedPence).toBe(275000 + monthly);
    expect((await billingView(db, row, person, env, api)).link).toBeUndefined();

    invoices.in_cycle = pay({ ...invoices.in_first, id: 'in_cycle', billing_reason: 'subscription_cycle' });
    expect(await deliver('invoice.paid', invoices.in_cycle)).toBe(204);
    expect(await deliver('invoice.paid', invoices.in_cycle)).toBe(204);
    const result = await liveReport(db);
    expect(result.matchedPence).toBe(275000 + 2 * monthly);
    expect(result.rows.filter((entry) => entry.stage === 'monthly' && entry.quoteHash === fingerprint &&
      entry.agreement === digest(terms.agreement) && entry.state === 'Matched')).toHaveLength(2);
  });

  it('links monthly payments after handover and holds failed renewals through retry', async () => {
    await submit('deposit');
    await deliver('invoice.paid', pay(invoices.in_0));
    row.project = { hash, terms, revision: 1, finalAccepted: { at: now } };
    await db.collection('opportunities').replaceOne({ _id: id }, row);
    await submit('balance');
    await deliver('invoice.paid', pay(invoices.in_1));
    row.project.handover = { at: now };
    row.project.revision++;
    await db.collection('opportunities').replaceOne({ _id: id }, row);
    expect((await billingView(db, row, person, env)).next).toBe('monthly');
    await submit('monthly', { subscription: 'sub_example' });

    for (const reason of ['subscription_create', 'subscription_cycle']) {
      const key = reason === 'subscription_create' ? 'in_first' : 'in_renew';
      const item = { ...invoices.in_1, id: key, total: 35000, amount_due: 35000, billing_reason: reason,
        collection_method: 'charge_automatically', parent: { subscription_details: { subscription: 'sub_example' } } };
      invoices[key] = item;

      if (key === 'in_renew') {
        expect(await deliver('invoice.payment_failed', item)).toBe(204);
        expect((await liveReport(db)).rows.filter((entry) => entry.unpaidRenewal)).toHaveLength(1);
      }

      expect(await deliver('invoice.paid', pay(item))).toBe(204);
    }

    const result = await liveReport(db);
    expect(result.matchedPence).toBe(310000);
    expect(result.rows.some((entry) => entry.state === 'Renewal review')).toBe(true);
    expect(result.rows.some((entry) => entry.unpaidRenewal)).toBe(false);
  });
});
