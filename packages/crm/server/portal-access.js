import { types } from 'node:util';

const archiveDuration = 60 * 24 * 60 * 60 * 1000;
const recordId = /^[a-f0-9]{32}$/;

export function validId(value) {
  return typeof value === 'string' && recordId.test(value);
}

function visibleItems(items, membership) {
  return items
    .filter((item) =>
      item.companyId === membership.companyId &&
      item.agreementId === membership.agreementId &&
      item.published === true &&
      validId(item._id) &&
      typeof item.title === 'string'
    )
    .map((item) => ({ id: item._id, title: item.title }));
}

// Bind only to a server-side session resolver. The identity ID is internal
// and mapped from the verified issuer and subject, never from request data.
export function createPortalReader(db, resolvePortalIdentity) {
  return async function readOverview(agreementId) {
    const identityId = await resolvePortalIdentity();

    if (!validId(identityId) || !validId(agreementId)) {
      return null;
    }

    const membership = await db.collection('portal_memberships').findOne({
      identityId,
      agreementId,
      status: 'active',
      depositVerified: true,
    });

    if (
      !membership ||
      membership.identityId !== identityId ||
      membership.agreementId !== agreementId ||
      membership.status !== 'active' ||
      membership.depositVerified !== true ||
      !validId(membership.companyId)
    ) {
      return null;
    }

    const { serviceEndsAt, companyId } = membership;
    const now = Date.now();
    let documentsOnly = false;

    if (serviceEndsAt !== null) {
      if (!types.isDate(serviceEndsAt) || !Number.isFinite(serviceEndsAt.getTime())) {
        return null;
      }

      const end = serviceEndsAt.getTime();

      if (now >= end + archiveDuration) {
        return null;
      }

      documentsOnly = now >= end;
    }

    const filter = { companyId, agreementId, published: true };
    const projection = { companyId: 1, agreementId: 1, published: 1, title: 1 };
    const documents = await db.collection('portal_documents').find(filter, { projection }).toArray();
    const overview = { documentsOnly, documents: visibleItems(documents, membership) };

    if (documentsOnly) {
      return overview;
    }

    const milestones = await db.collection('portal_milestones').find(filter, { projection }).toArray();

    const inputs = await db.collection('portal_inputs').find(filter, { projection }).toArray();
    const tickets = await db.collection('portal_tickets').find(filter, { projection }).toArray();
    return { ...overview, milestones: visibleItems(milestones, membership), inputs: visibleItems(inputs, membership),
      tickets: visibleItems(tickets, membership) };
  };
}
