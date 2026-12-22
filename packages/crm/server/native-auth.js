import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { TOTP, Secret } from 'otpauth';
import QRCode from 'qrcode';
import { check, digest } from './commercial.js';
import { verificationHtml } from './portal-email.js';
import { invitationDigest } from './invitations.js';
import { clientMode } from './client-area.js';
import { databaseFor } from './setup.js';

const rpID = 'www.william-purnell.com';
export const nativeOrigin = 'https://' + rpID;
export const nativeIssuer = nativeOrigin + '/portal/device';
const minute = 60000;
const random = () => randomBytes(32).toString('hex');
const derive = promisify(scrypt);
let cleanupDb;

export async function cleanupDevices(records, env = process.env, db) {
  if (!clientMode(env) || env.PORTAL_NATIVE_LIVE !== 'enabled') {
    return;
  }

  const auth = db || (cleanupDb ??= databaseFor('portal', env).db);
  const users = auth.collection('device_live');
  const cutoff = Date.now() - 3600000;
  const due = { created: { $lt: cutoff }, $or: [{ checked: { $exists: false } }, { checked: { $lt: cutoff } }] };

  for await (const row of users.find(due, { projection: { subject: 1 } }).limit(25)) {
    const query = { _id: row._id, subject: row.subject };
    const binding = digest([nativeIssuer, row.subject]);
    const linked = await records.collection('preferences').findOne({ _id: 'client-binding:' + binding });
    if (linked) {
      await users.updateOne(query, { $set: { checked: Date.now() } });
    } else {
      await users.deleteOne(query);
      await auth.collection('device_flows').deleteMany({ subject: row.subject, user: row._id });
    }
  }
}

async function passwordHash(password, salt) {
  check(typeof password === 'string' && password.length >= 15 && password.length <= 256);
  return derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 });
}

function authenticator(secret, label) {
  return new TOTP({ issuer: 'William Purnell', label, secret, period: 30, digits: 6 });
}

export function nativeAuth(db, { key, space, accounts, send, now = Date.now }) {
  check(/^[a-f0-9]{64}$/.test(key) && ['live', 'preview'].includes(space));
  const users = db.collection('device_' + space);
  const transient = db.collection('device_flows');
  const audit = db.collection('device_audit');
  const secret = Buffer.from(key, 'hex');
  const mac = (value) => createHmac('sha256', secret).update(JSON.stringify([space, value])).digest('hex');

  async function prepare() {
    await transient.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
    await audit.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
    await users.createIndex({ 'devices.id': 1 }, { unique: true, sparse: true });
  }

  function seal(value, subject) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', secret, iv);
    cipher.setAAD(Buffer.from(subject));
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }

  function open(value, subject) {
    const data = Buffer.from(value, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', secret, data.subarray(0, 12));
    cipher.setAAD(Buffer.from(subject));
    cipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
  }

  async function log(subject, action) {
    await audit.insertOne({ space, subject, action, at: new Date(now()), expires: new Date(now() + 90 * 86400000) });
  }

  async function limit(bucket, max, period = 10 * minute) {
    const _id = mac(['limit', bucket, Math.floor(now() / period)]);
    const row = await transient.findOneAndUpdate({ _id }, {
      $inc: { count: 1 }, $setOnInsert: { expires: new Date(now() + period) },
    }, { upsert: true, returnDocument: 'after' });
    check(row.count <= max);
  }

  async function save(kind, data, duration = 5 * minute) {
    const token = random();
    await transient.insertOne({ _id: mac([kind, token]), ...data, expires: new Date(now() + duration) });
    return token;
  }

  async function take(token, kind) {
    check(typeof token === 'string' && /^[a-f0-9]{64}$/.test(token));
    const flow = await transient.findOneAndDelete({ _id: mac([kind, token]), expires: { $gt: new Date(now()) } });
    check(flow);
    return flow;
  }

  async function resolve(user) {
    check(user?.subject);
    const member = await accounts.identity(nativeIssuer, user.subject);
    check(member?.active && mac(['name', member.email]) === user._id);
    return member._id;
  }

  async function session(token) {
    if (!token) {
      return null;
    }

    const entry = await transient.findOneAndUpdate({
      _id: mac(['session', token]), expires: { $gt: new Date(now()) }, touched: { $gt: now() - 30 * minute },
    }, { $set: { touched: now() } });

    if (!entry) {
      return null;
    }

    const user = await users.findOne({ _id: entry.user, subject: entry.subject, version: entry.version });
    return { user, member: await resolve(user), fresh: entry.at > now() - 5 * minute, device: entry.device };
  }

  async function logout(token) {
    await transient.deleteOne({ _id: mac(['session', token]) });
  }

  async function login(user, device, old) {
    const member = await resolve(user);
    const method = device ? 'passkey' : 'totp';
    await accounts.recordLogin(member, method);
    await log(user.subject, 'login-' + method);
    await logout(old);

    return { session: await save('session', {
      user: user._id, subject: user.subject, version: user.version,
      at: now(), touched: now(), device,
    }, 8 * 60 * minute) };
  }

  async function invitation(input) {
    if ('link' in input) {
      check(typeof input.link === 'string' && /^[a-f0-9]{64}$/.test(input.link) &&
        !('code' in input) && !('email' in input));
      return accounts.resolveLink(invitationDigest(input.link));
    }

    check(typeof input.email === 'string' && input.email.length <= 254);
    return { name: input.email.trim().toLowerCase(), grant: invitationDigest(input.code?.trim()) };
  }

  async function start(input) {
    const { name, grant, direct } = await invitation(input);
    check(grant && await accounts.invited(grant, name));

    const id = mac(['name', name]);
    await limit(['setup', id], 5);
    const previous = await users.findOne({ _id: id });

    if (previous) {
      check(!await accounts.identity(nativeIssuer, previous.subject));
    }

    const data = { id, name, grant, subject: random(), previous: previous?.subject };

    if (direct === true && (!previous || space === 'preview')) {
      return { flow: await save('setup', data), choose: true };
    }

    const code = String(randomInt(10000000, 100000000));
    const flow = await save('email', { data, proof: mac([data.subject, code]) });
    await send(name, 'Verify your project invitation', 'Enter ' + code +
      ' in the portal within five minutes. Never share this code. If you did not start setup, contact William.',
      verificationHtml(code));
    return { flow, verify: true };
  }

  async function enrol(data, fields) {
    const user = { _id: data.id, subject: data.subject, version: 1, created: now(), ...fields };
    if (data.previous) {
      check(!await accounts.identity(nativeIssuer, data.previous));
      const result = await users.replaceOne({ _id: data.id, subject: data.previous, created: { $lt: now() - 5 * minute } }, user);
      check(result.modifiedCount === 1);
    } else {
      await users.insertOne(user);
    }

    try {
      await accounts.redeem(data.grant, { issuer: nativeIssuer, subject: user.subject, email: data.name });
    } catch (error) {
      if (!await accounts.identity(nativeIssuer, user.subject)) {
        await users.deleteOne({ _id: user._id, subject: user.subject });
      }
      throw error;
    }

    await log(user.subject, 'enrolled');
    return login(user, fields.devices?.[0]?.id || null, '');
  }

  async function requestChange(input, token) {
    const current = await session(token);
    check(current?.fresh);
    const { user } = current;
    const { action } = input;
    const id = action === 'remove' ? input.id : null;

    if (action === 'remove') {
      check(typeof id === 'string' && user.devices?.some((device) => device.id === id) &&
        (user.otp || user.devices.length > 1) && id !== current.device);
    }

    check(action !== 'add' || (user.devices?.length || 0) < 5);
    await limit(['change', user._id], 5);
    const member = await accounts.identity(nativeIssuer, user.subject);
    check(member?.active && mac(['name', member.email]) === user._id);
    const purpose = { add: 'add a passkey', remove: 'remove a passkey', revoke: 'sign out on all devices' }[action];
    const code = String(randomInt(10000000, 100000000));
    const flow = await save('change', {
      action, id, subject: user.subject, version: user.version, proof: mac(['change', token, action, id, code]),
    });
    await send(member.email, 'Confirm your portal security change', 'Enter ' + code + ' to ' + purpose +
      ' within five minutes. If you didn’t request this, contact William immediately.', verificationHtml(code, purpose));
    return { flow, change: purpose };
  }

  async function act(input, flow, token, source) {
    let { action } = input;
    if (action === 'logout') {
      await logout(token);
      return { clear: true };
    }

    await limit(['source', source], 60, minute);
    await limit('global', 300, minute);

    if (['add', 'remove', 'revoke'].includes(action)) {
      return requestChange(input, token);
    }

    let change;
    if (action === 'verify-change') {
      change = await take(flow, 'change');
      const current = await session(token);
      check(current?.fresh && current.user.subject === change.subject && current.user.version === change.version &&
        change.proof === mac(['change', token, change.action, change.id, input.code]));
      action = change.action;
    }

    if (action === 'setup') {
      return start(input);
    }

    if (action === 'verify') {
      const attempt = await take(flow, 'email');
      check(attempt.proof === mac([attempt.data.subject, input.code]));
      return { flow: await save('setup', attempt.data), name: attempt.data.name };
    }

    if (action === 'authenticate') {
      const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
      return { options, flow: await save('login', { challenge: options.challenge }) };
    }

    if (action === 'assert') {
      const { challenge } = await take(flow, 'login');
      const id = input.response?.id;
      check(typeof id === 'string' && id.length <= 1500);
      const user = await users.findOne({ 'devices.id': id });
      const device = user?.devices.find((item) => item.id === id);
      check(device);

      const result = await verifyAuthenticationResponse({
        response: input.response, expectedChallenge: challenge, expectedOrigin: nativeOrigin,
        expectedRPID: rpID, requireUserVerification: true,
        credential: { id, publicKey: Buffer.from(device.key, 'base64'), counter: device.counter },
      });
      check(result.verified && result.authenticationInfo.userVerified);
      const update = await users.updateOne({
        _id: user._id, subject: user.subject, version: user.version,
        devices: { $elemMatch: { id, counter: device.counter } },
      }, { $set: { 'devices.$.counter': result.authenticationInfo.newCounter } });
      check(update.matchedCount);
      return login(user, id, token);
    }

    if (action === 'password') {
      check(typeof input.email === 'string' && input.email.length <= 254);
      const id = mac(['name', input.email.trim().toLowerCase()]);
      await limit(['password', id], 6);
      await limit('hash', 12, minute);

      const user = await users.findOne({ _id: id });
      const hash = await passwordHash(input.password, user?.salt || random());
      check(user?.otp && timingSafeEqual(hash, Buffer.from(user.hash, 'hex')));
      check(typeof input.code === 'string' && /^[0-9]{6}$/.test(input.code));
      const otp = authenticator(open(user.otp, user.subject), 'Portal');
      const delta = otp.validate({ token: input.code, timestamp: now(), window: 1 });
      check(delta !== null);
      const step = Math.floor(now() / 30000) + delta;
      const result = await users.updateOne({ _id: id, subject: user.subject, last: { $lt: step } }, { $set: { last: step } });
      check(result.modifiedCount);
      return login(user, null, token);
    }

    if (action === 'otp') {
      const data = await take(flow, 'setup');
      const secret = new Secret({ size: 20 });
      const uri = authenticator(secret, data.name).toString();
      return {
        qr: await QRCode.toDataURL(uri), secret: secret.base32,
        flow: await save('otp', { data, otp: seal(secret.base32, data.subject) }),
      };
    }

    if (action === 'confirm') {
      const { data, otp } = await take(flow, 'otp');
      check(typeof input.code === 'string' && /^[0-9]{6}$/.test(input.code));
      const delta = authenticator(open(otp, data.subject), data.name)
        .validate({ token: input.code, timestamp: now(), window: 1 });
      check(delta !== null);
      await limit('hash', 12, minute);
      const salt = random();
      const hash = await passwordHash(input.password, salt);
      return enrol(data, { salt, hash: hash.toString('hex'), otp, last: Math.floor(now() / 30000) + delta });
    }

    if (action === 'register' || action === 'add') {
      const current = action === 'add' ? await session(token) : null;
      check(action !== 'add' || (change && current?.fresh && (current.user.devices?.length || 0) < 5));
      const data = current ? { subject: current.user.subject, version: current.user.version,
        verifiedSession: mac(['change', token]),
        name: (await accounts.identity(nativeIssuer, current.user.subject)).email } : await take(flow, 'setup');
      const options = await generateRegistrationOptions({
        rpID, rpName: 'William Purnell', userID: Buffer.from(data.subject, 'hex'), userName: data.name,
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: (current?.user.devices || []).map(({ id }) => ({ id })),
      });
      return { options, flow: await save('register', { data, challenge: options.challenge }) };
    }

    if (action === 'attest') {
      const { data, challenge } = await take(flow, 'register');
      const result = await verifyRegistrationResponse({
        response: input.response, expectedChallenge: challenge, expectedOrigin: nativeOrigin,
        expectedRPID: rpID, requireUserVerification: true,
      });
      check(result.verified && result.registrationInfo.userVerified);
      const { id, publicKey, counter } = result.registrationInfo.credential;
      const device = { id, key: Buffer.from(publicKey).toString('base64'), counter, created: now() };

      if (!data.version) {
        return enrol(data, { devices: [device] });
      }

      const current = await session(token);
      check(current?.fresh && current.user.subject === data.subject && current.user.version === data.version &&
        data.verifiedSession === mac(['change', token]));
      const update = await users.updateOne({ _id: current.user._id, subject: data.subject, version: data.version,
        'devices.id': { $ne: id } }, { $push: { devices: device }, $inc: { version: 1 } });
      check(update.modifiedCount);
      await log(data.subject, 'device-added');
      return { clear: true };
    }

    const current = await session(token);
    check(change && current?.fresh && ['remove', 'revoke'].includes(action));
    const { user } = current;
    const changes = { $inc: { version: 1 } };

    if (action === 'remove') {
      check(user.devices?.some((device) => device.id === change.id) &&
        (user.otp || user.devices.length > 1) && change.id !== current.device);
      changes.$pull = { devices: { id: change.id } };
    }

    const changed = await users.updateOne({ _id: user._id, subject: user.subject, version: user.version }, changes);
    check(changed.modifiedCount);
    await log(user.subject, action);
    return { clear: true };
  }

  return { prepare, session, act };
}
