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
  const binding = (user) => ({
    ...context, _id: 'owner-key:' + ownerSubject + ':' + user.version, identityId: user._id, version: user.version,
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

  async function begin(request, reset, next = null) {
    if (next && !/^((report=(payments(-[a-f0-9]{32})?|invoice-[a-f0-9]{64}))|(quote|project)=booking:[a-f0-9]{32})$/.test(next)) {
      return null;
    }

    const user = await identity(ownerSubject);
    const device = user && await credentials.findOne(binding(user));

    if (!device) {
      return null;
    }

    await cancel(request);
    const token = random();
    const id = digest(token);
    const options = await generateAuthenticationOptions({
      rpID, allowCredentials: [{ id: device.id }], userVerification: 'required',
    });

    await attempts.insertOne({
      ...context, _id: 'step:' + id, key: device.key, options, next,
      parent: next ? cookieId(request, sessionCookie) : null,
      expiresAt: new Date(Date.now() + lifetime),
    });

    return respond(303, base + '?security=verify', [reset, cookie(name, token, 300)].filter(Boolean));
  }

  async function manage(request) {
    const id = await resolve(request);

    if (!id) {
      return null;
    }

    const user = await identity(ownerSubject);
    const session = {
      ...context, _id: cookieId(request, sessionCookie), identityId: id, version: user?.version,
      googleMfaAt: { $gte: Date.now() - lifetime }, expiresAt: { $gt: new Date() },
    };

    if (!user || user._id !== id || !await sessions.findOne(session)) {
      return null;
    }

    return { user, session };
  }

  async function view(request, mode) {
    if (mode === 'verify') {
      const flow = await attempts.findOne(pending(request));
      return flow ? { mode, options: flow.options, next: flow.next } : null;
    }

    const current = await manage(request);

    if (!current) {
      return null;
    }

    const device = await credentials.findOne(binding(current.user));

    if (device) {
      return { mode: 'remove', key: device.key };
    }

    const options = await generateRegistrationOptions({
      rpID, rpName: 'William Purnell CRM', userID: Buffer.from(ownerSubject, 'hex'),
      userName: 'William Purnell · CRM owner',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const result = await sessions.updateOne(current.session, { $set: { enrol: options.challenge } });
    return result.matchedCount ? { mode: 'register', options } : null;
  }

  async function submit(request, mode, body = request.body) {
    const denied = () => respond(403);

    if (!sameOriginPost(request) || request.headers.get('content-type') !== 'application/json') {
      return denied();
    }

    try {
      const response = JSON.parse(await boundedText(body, 65536));
      const checks = { response, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true };

      if (mode === 'verify') {
        const flow = await attempts.findOneAndDelete(pending(request));
        if (flow?.next && (flow.parent !== cookieId(request, sessionCookie) || !await resolve(request))) {
          return denied();
        }

        const user = flow && await identity(ownerSubject);
        const device = user && await credentials.findOne({ ...binding(user), key: flow.key });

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
        }, { $set: { counter: result.authenticationInfo.newCounter } });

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
        const removed = await credentials.deleteOne({ ...filter, key: response.remove });
        return respond(removed.deletedCount ? 204 : 403);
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
      const key = random();
      await credentials.insertOne({
        ...filter, key, id, publicKey: Buffer.from(publicKey).toString('base64'), counter,
      });

      return await valid(current.user, key) ? respond(204) : denied();
    } catch {
      return denied();
    }
  }

  return { begin, clear, cancel, registered, valid, view, submit };
}
