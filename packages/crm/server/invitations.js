import { createHash, randomBytes } from 'node:crypto';
import { types } from 'node:util';
import { validId } from './portal-access.js';

const day = 86400000;

export function activationKey(code) {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(code)) {
    throw new Error('Invalid invitation');
  }

  return createHash('sha256').update('portal-activation-v1:' + code).digest('hex');
}

export function invitationDigest(token) {
  if (typeof token !== 'string' || !/^(?:[a-f0-9]{64}|[A-Za-z0-9_-]{22})$/.test(token)) {
    return null;
  }

  return createHash('sha256').update(token).digest('hex');
}

function eligible(record, now) {
  return record?.status === 'eligible' && record.depositVerified === true &&
    validId(record.companyId) && validId(record.agreementId) &&
    typeof record.email === 'string' && record.email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email) &&
    (record.serviceEndsAt === null ||
      (types.isDate(record.serviceEndsAt) && record.serviceEndsAt.getTime() > now));
}

async function approvingOwner(request, grantId, ownerAuth, origin) {
  if (!validId(grantId) || request.method !== 'POST' || !origin.startsWith('https://') ||
      new URL(request.url).origin !== origin || request.headers.get('origin') !== origin) {
    return null;
  }

  const actor = await ownerAuth.resolveOwner(request);

  return validId(actor) ? actor : null;
}

// A stale approval screen must never withdraw a replacement invitation.
export function ownerWithdrawal(portalDb, ownerAuth, origin) {
  return async function withdraw(request, grantId, invitationId) {
    if (!validId(invitationId)) {
      return false;
    }

    const actor = await approvingOwner(request, grantId, ownerAuth, origin);

    if (!actor) {
      return false;
    }

    const now = new Date();
    const result = await portalDb.collection('portal_eligibility').updateOne({
      _id: grantId, status: 'eligible', 'invite.id': invitationId,
      'invite.digest': { $type: 'string' }, 'invite.expiresAt': { $gt: now },
    }, {
      $unset: { 'invite.digest': '' },
      $set: { 'invite.withdrawnBy': actor, 'invite.withdrawnAt': now },
    });

    return result.modifiedCount === 1;
  };
}

// Only the owner service can issue invitations. The recipient and agreement
// come from a trusted payment and contact projection, never the request body.
export function ownerInvitations(portalDb, ownerAuth, origin) {
  const grants = portalDb.collection('portal_eligibility');

  return async function issue(request, grantId) {
    const approvedBy = await approvingOwner(request, grantId, ownerAuth, origin);

    if (!validId(approvedBy)) {
      return null;
    }

    const grant = await grants.findOne({ _id: grantId });
    const now = Date.now();

    if (!eligible(grant, now)) {
      return null;
    }

    const token = randomBytes(32).toString('hex');
    const invite = {
      id: randomBytes(16).toString('hex'),
      digest: invitationDigest(token),
      approvedBy,
      approvedAt: new Date(now),
      expiresAt: new Date(Math.min(now + day, grant.serviceEndsAt?.getTime() ?? Infinity)),
      email: grant.email,
      agreementId: grant.agreementId,
      companyId: grant.companyId,
    };
    const updated = await grants.updateOne({
      _id: grantId,
      serviceEndsAt: grant.serviceEndsAt,
      email: grant.email,
      agreementId: grant.agreementId,
      companyId: grant.companyId,
      status: 'eligible',
      depositVerified: true,
    }, { $set: { invite } });

    if (!updated.matchedCount) {
      return null;
    }

    // Pass to the approved mail dispatcher only. Never return the token to a browser.
    return { token, invitationId: invite.id, recipient: grant.email, expiresAt: invite.expiresAt };
  };
}

// Privileged provisioning worker. Bind both databases to one transaction-capable
// MongoClient. The ordinary portal reader has no membership write permissions.
export function invitationRedeemer(authDb, portalDb) {
  if (authDb.client !== portalDb.client) {
    throw new Error('Provisioning requires a shared transaction client');
  }

  const grants = portalDb.collection('portal_eligibility');
  const identities = authDb.collection('identities');
  const memberships = portalDb.collection('portal_memberships');

  return async function redeem(digest, verified) {
    if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest) ||
        typeof verified?.email !== 'string' || typeof verified.subject !== 'string' ||
        !verified.subject || typeof verified.issuer !== 'string' || !verified.issuer.startsWith('https://')) {
      return false;
    }

    return authDb.client.withSession((session) => session.withTransaction(async () => {
      const grant = await grants.findOne({ 'invite.digest': digest }, { session });
      const now = Date.now();

      if (!eligible(grant, now) || grant.invite.digest !== digest ||
          grant.invite.companyId !== grant.companyId || grant.invite.agreementId !== grant.agreementId ||
          grant.invite.email !== grant.email || grant.email !== verified.email ||
          !validId(grant.invite.approvedBy) || !types.isDate(grant.invite.expiresAt) ||
          !(grant.invite.expiresAt.getTime() > now)) {
        return false;
      }

      const { issuer, subject, email } = verified;
      const user = await identities.findOne({ issuer, subject }, { session });

      if (user && (user.active !== true || user.email !== email || !validId(user._id) ||
          user.issuer !== issuer || user.subject !== subject ||
          !Number.isSafeInteger(user.version) || user.version < 1)) {
        return false;
      }

      const identityId = user?._id ?? randomBytes(16).toString('hex');
      const { agreementId, companyId, serviceEndsAt } = grant;

      if (await memberships.findOne({ identityId, agreementId }, { session })) {
        return false;
      }

      const redeemedAt = new Date(now);
      const result = await grants.updateOne({
        _id: grant._id, 'invite.digest': digest, status: 'eligible', depositVerified: true,
      }, {
        $set: { status: 'redeemed', redeemedAt, identityId },
        $unset: { 'invite.digest': '' },
      }, { session });

      if (!result.matchedCount) {
        return false;
      }

      if (!user) {
        await identities.insertOne({
          _id: identityId, issuer, subject, email, active: true, version: 1,
        }, { session });
      }

      await memberships.insertOne({
        identityId, agreementId, companyId, serviceEndsAt, depositVerified: true,
        status: 'active', grantedAt: redeemedAt, approvedBy: grant.invite.approvedBy,
      }, { session });

      return true;
    }));
  };
}

// The reconciled payment worker calls this on a confirmed deposit reversal.
// Editing eligibility alone would leave already issued memberships active.
export async function reverseDeposit(portalDb, companyId, agreementId) {
  if (!validId(companyId) || !validId(agreementId)) {
    return false;
  }

  const scope = { companyId, agreementId };

  return portalDb.client.withSession((session) => session.withTransaction(async () => {
    await portalDb.collection('portal_eligibility').updateMany(scope, {
      $set: { status: 'revoked', depositVerified: false },
      $unset: { 'invite.digest': '' },
    }, { session });
    await portalDb.collection('portal_memberships').updateMany(scope, {
      $set: { status: 'revoked', depositVerified: false },
    }, { session });

    return true;
  }));
}

// Only a trusted recovery worker may suspend an identity. Recovery itself
// requires separate verification and never reassigns access by email.
export async function suspendForRecovery(authDb, identityId) {
  if (!validId(identityId)) {
    return false;
  }

  return authDb.client.withSession((session) => session.withTransaction(async () => {
    const result = await authDb.collection('identities').updateOne({
      _id: identityId, active: true,
    }, {
      $set: { active: false, suspendedAt: new Date() },
      $inc: { version: 1 },
    }, { session });
    await authDb.collection('sessions').deleteMany({ identityId }, { session });

    return result.modifiedCount === 1;
  }));
}
