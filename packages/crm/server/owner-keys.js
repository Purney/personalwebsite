import { randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { boundedText } from './recording-review.js';

const lifetime = 300000;
const name = '__Host-crm-step';
const random = () => randomBytes(32).toString('hex');

export function ownerKeys({
  db, context, ownerSubject, identity, digest, cookieId, cookie, respond, issueSession,
  sessionCookie, resolve, sameOriginPost, base,
}) {
  const { origin } = context;
  const rpID = new URL(origin).hostname;
  const clear = cookie(name, '', 0);
  const attempts = db.collection('login_attempts');
  const sessions = db.collection('sessions');
  // This collection already permits owner auth writes. Only rate buckets have a TTL date.
  const credentials = db.collection('login_limits');
  const slots = (user) => {
    const prefix = 'owner-key:' + ownerSubject + ':' + user.version;
    return Array.from({ length: 10 }, (_, i) => i ? prefix + ':' + i : prefix);
  };

  const binding = (user) => ({
    ...context, _id: { $in: slots(user) }, identityId: user._id, version: user.version,
  });

  const pending = (request) => ({
    ...context, _id: 'step:' + cookieId(request, name), expiresAt: { $gt: new Date() },
  });

  async function registered() {
    const user = await identity(ownerSubject);
    return Boolean(user && await credentials.findOne(binding(user), { projection: { _id: 1 } }));
  }

  async function valid(user, key) {
    return Boolean(await credentials.findOne({ ...binding(user), key }));
  }

  async function cancel(request) {
    await attempts.deleteOne(pending(request));
  }

  async function direct(request) {
    if (!sameOriginPost(request) || request.headers.get('content-type') !== 'application/json') {
      return respond(403);
    }

    const bucket = Math.floor(Date.now() / 60000);
    const limit = await credentials.findOneAndUpdate(
      { _id: 'owner-direct:' + bucket },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * 60000) } },
      { upsert: true, returnDocument: 'after' }
    );

    if (limit.count > 60) {
      return respond(429);
    }

    const user = await identity(ownerSubject);
    const devices = user ? await credentials.find(binding(user), { projection: { key: 1 } }).toArray() : [];
    const token = random();
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    await cancel(request);
    await attempts.insertOne({
      ...context, _id: 'step:' + digest(token), direct: true, keys: devices.map((item) => item.key),
      options, expiresAt: new Date(Date.now() + lifetime),
    });

    return Response.json(options, { headers: {
      'Cache-Control': 'private, no-store', 'Set-Cookie': cookie(name, token, 300),
    } });
  }

  const initialLock = 'owner-initial:' + ownerSubject;

  async function canSetUp(user) {
    return user && !await credentials.findOne({ _id: initialLock }) &&
      !await credentials.findOne({ app: 'crm', identityId: user._id, publicKey: { $exists: true } });
  }

  async function registrationOptions(devices) {
    return generateRegistrationOptions({
      rpID, rpName: 'William Purnell CRM', userID: Buffer.from(ownerSubject, 'hex'),
      userName: 'William Purnell · CRM owner',
      excludeCredentials: devices.map(({ id }) => ({ id })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
  }

  // Called only after a fresh, signed Google response for the pinned owner.
  // This cookie can stage a single candidate. It never authenticates a CRM session.
  async function setup(request, reset) {
    const user = await identity(ownerSubject);

    if (!await canSetUp(user)) {
      return null;
    }

    await cancel(request);
    const token = random();
    const options = await registrationOptions([]);
    await attempts.insertOne({
      ...context, _id: 'step:' + digest(token), setup: true, identityId: user._id,
      version: user.version, options, expiresAt: new Date(Date.now() + lifetime),
    });

    return respond(303, base + '?security=setup', [reset, cookie(name, token, 300)]);
  }

  async function stage(request, response, checks) {
    const flow = await attempts.findOneAndDelete({ ...pending(request), setup: true });
    const user = flow && await identity(ownerSubject);

    if (!user || user._id !== flow.identityId || user.version !== flow.version || !await canSetUp(user)) {
      return respond(403);
    }

    const result = await verifyRegistrationResponse({ ...checks, expectedChallenge: flow.options.challenge });

    if (!result.verified || !result.registrationInfo.userVerified) {
      return respond(403);
    }

    const { id, publicKey, counter } = result.registrationInfo.credential;
    const reference = randomBytes(16).toString('hex');
    await attempts.insertOne({
      ...context, _id: 'candidate:' + digest(reference), identityId: user._id, version: user.version,
      subject: ownerSubject, id, publicKey: Buffer.from(publicKey).toString('base64'), counter,
      expiresAt: new Date(Date.now() + 10 * 60000),
    });

    return Response.json({ reference }, {
      headers: { 'Cache-Control': 'private, no-store', 'Set-Cookie': clear },
    });
  }

  async function begin(request, reset, next = null) {
    if (next && next !== 'security=manage' && !/^((report=(payments(-[a-f0-9]{32})?|invoice-[a-f0-9]{64}))|(quote|project)=booking:[a-f0-9]{32})$/.test(next)) {
      return null;
    }

    const user = await identity(ownerSubject);
    const devices = user ? await credentials.find(binding(user)).toArray() : [];

    if (!devices.length) {
      return null;
    }

    await cancel(request);
    const token = random();
    const id = digest(token);
    const options = await generateAuthenticationOptions({
      rpID, allowCredentials: devices.map(({ id }) => ({ id })), userVerification: 'required',
    });

    await attempts.insertOne({
      ...context, _id: 'step:' + id, keys: devices.map((item) => item.key), options, next,
      parent: next ? cookieId(request, sessionCookie) : null,
      expiresAt: new Date(Date.now() + lifetime),
    });

    return respond(303, base + '?security=verify', [reset, cookie(name, token, 300)].filter(Boolean));
  }

  async function manage(request) {
    const id = await resolve(request, true);

    if (!id) {
      return null;
    }

    const user = await identity(ownerSubject);
    const session = {
      ...context, _id: cookieId(request, sessionCookie), identityId: id, version: user?.version,
      $or: [{ googleMfaAt: { $gte: Date.now() - lifetime } }, { passkeyAt: { $gte: Date.now() - lifetime } }],
      expiresAt: { $gt: new Date() },
    };

    const proof = user && user._id === id && await sessions.findOne(session);

    if (!proof) {
      return null;
    }

    return { user, session, ownerKey: proof.ownerKey };
  }

  async function view(request, mode) {
    if (mode === 'setup' || mode === 'verify') {
      const flow = await attempts.findOne({ ...pending(request), setup: mode === 'setup' ? true : { $ne: true } });
      return flow ? { mode, options: flow.options, next: flow.next } : null;
    }

    const current = await manage(request);

    if (!current) {
      return null;
    }

    const devices = await credentials.find(binding(current.user)).toArray();
    const list = devices.map((item) => ({
      key: item.key, label: item.label || 'Owner passkey', created: item.created, lastUsed: item.lastUsed,
      current: item.key === current.ownerKey,
    }));

    if (devices.length >= slots(current.user).length) {
      return { mode: 'register', list };
    }

    const options = await registrationOptions(devices);
    const result = await sessions.updateOne(current.session, { $set: { enrol: options.challenge } });
    return result.matchedCount ? { mode: 'register', options, list } : null;
  }

  async function submit(request, mode, body = request.body) {
    const denied = () => respond(403);

    if (!sameOriginPost(request) || request.headers.get('content-type') !== 'application/json') {
      return denied();
    }

    try {
      const response = JSON.parse(await boundedText(body, 65536));
      const checks = { response, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true };

      if (mode === 'setup') {
        return await stage(request, response, checks);
      }

      if (mode === 'verify') {
        const flow = await attempts.findOneAndDelete({ ...pending(request), setup: { $ne: true } });
        if (flow?.next && (flow.parent !== cookieId(request, sessionCookie) || !await resolve(request))) {
          return denied();
        }

        const user = flow && await identity(ownerSubject);

        if (!user || typeof response.id !== 'string' || !Array.isArray(flow.keys) ||
            (flow.direct && response.response?.userHandle !== Buffer.from(ownerSubject, 'hex').toString('base64url'))) {
          return denied();
        }

        const device = await credentials.findOne({ ...binding(user), key: { $in: flow.keys }, id: response.id });

        if (!device || response.id !== device.id) {
          return denied();
        }

        const result = await verifyAuthenticationResponse({
          ...checks, expectedChallenge: flow.options.challenge,
          credential: { id: device.id, publicKey: Buffer.from(device.publicKey, 'base64'), counter: device.counter },
        });

        if (!result.verified || !result.authenticationInfo.userVerified) {
          return denied();
        }

        const update = await credentials.updateOne({
          ...binding(user), key: device.key, counter: device.counter,
        }, { $set: { counter: result.authenticationInfo.newCounter, lastUsed: Date.now() } });

        if (!update.matchedCount) {
          return denied();
        }

        return issueSession(request, user, clear, { ownerKey: device.key, passkeyAt: Date.now() });
      }

      const current = await manage(request);

      if (!current) {
        return denied();
      }

      const filter = binding(current.user);

      if (typeof response.remove === 'string') {
        if (current.ownerKey === response.remove) {
          return denied();
        }

        // Removing the last registered device must never reopen initial setup.
        await credentials.updateOne({ _id: initialLock }, { $setOnInsert: { at: new Date() } }, { upsert: true });
        const removed = await credentials.deleteOne({ ...filter, key: response.remove });

        if (!removed.deletedCount) {
          return denied();
        }

        await sessions.deleteMany({ ...context, identityId: current.user._id, ownerKey: response.remove });
        return respond(204);
      }

      const label = response.label ?? 'Owner passkey';

      if (typeof label !== 'string' || !label.trim() || label.length > 48 ||
          /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(label)) {
        return denied();
      }

      const session = await sessions.findOneAndUpdate({
        ...current.session, enrol: { $type: 'string' },
      }, { $unset: { enrol: '' } });

      if (!session) {
        return denied();
      }

      const result = await verifyRegistrationResponse({ ...checks, expectedChallenge: session.enrol });

      if (!result.verified || !result.registrationInfo.userVerified) {
        return denied();
      }

      const { id, publicKey, counter } = result.registrationInfo.credential;
      const devices = await credentials.find(filter).toArray();
      const slot = slots(current.user).find((value) => !devices.some((device) => device._id === value));

      if (!slot || devices.some((device) => device.id === id)) {
        return denied();
      }

      const key = random();
      await credentials.insertOne({
        ...filter, _id: slot, key, id, created: Date.now(), label: label.trim(),
        publicKey: Buffer.from(publicKey).toString('base64'), counter,
      });

      return await valid(current.user, key) ? respond(204) : denied();
    } catch {
      return denied();
    }
  }

  return { begin, direct, setup, clear, cancel, registered, valid, view, submit };
}
