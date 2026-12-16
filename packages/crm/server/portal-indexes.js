// Run during provisioning with migration credentials, never on a portal request.
export async function createPortalIndexes(db) {
  await db.collection('portal_eligibility').createIndex(
    { 'invite.digest': 1 },
    { unique: true, sparse: true }
  );

  await db.collection('portal_memberships').createIndex(
    { identityId: 1, agreementId: 1 },
    { unique: true }
  );

  for (const collection of ['portal_documents', 'portal_milestones', 'portal_inputs', 'portal_tickets']) {
    await db.collection(collection).createIndex({
      companyId: 1,
      agreementId: 1,
      published: 1,
    });
  }
}
