import { createHash } from 'node:crypto';
import { createPortalReader } from '../../../packages/crm/server/portal-access.js';

const fixture = 'portal-pilot-v1';
const panels = {
  inputs: 'Share a redacted issue sheet and two sample drawings.',
  milestones: 'Next step · Review the first drawing search demo',
  documents: 'Drawing search · Agreed scope.pdf',
  tickets: 'Resolved · Revision labels in search results',
};

function project(pin, other = false) {
  if (!/^[a-f0-9]{64}$/.test(pin)) {
    throw new Error('Test account required');
  }

  const id = (label) => createHash('sha256').update([fixture, pin, other, label].join(':')).digest('hex').slice(0, 32);
  const scope = { companyId: id('company'), agreementId: id('agreement') };
  const membership = {
    ...scope, _id: id('membership'), identityId: id('identity'), status: 'active',
    depositVerified: true, serviceEndsAt: null, fixture,
  };
  const items = Object.entries(panels).map(([key, title]) => ({
    key,
    visible: { ...scope, _id: id(key), title: other ? 'Cedar Works · ' + key : title, published: true, fixture },
    draft: { ...scope, _id: id(key + '-draft'), title: 'Unpublished', published: false, fixture },
  }));

  return { membership, items };
}

export async function seedPilot(db, pin) {
  async function insert(name, row) {
    await db.collection('pilot_portal_' + name).updateOne(
      { _id: row._id, fixture }, { $setOnInsert: row }, { upsert: true }
    );
  }

  for (const { membership, items } of [project(pin), project(pin, true)]) {
    await insert('memberships', membership);

    for (const { key, visible, draft } of items) {
      await insert(key, visible);
      await insert(key, draft);
    }
  }
}

function reader(db, identityId) {
  return createPortalReader({ collection: (name) => db.collection('pilot_' + name) }, async () => identityId);
}

async function checkedOverview(db, { membership, items }) {
  const result = await reader(db, membership.identityId)(membership.agreementId);

  if (!result || result.documentsOnly || !items.every(({ key, visible }) =>
    result[key]?.length === 1 && result[key][0].id === visible._id && result[key][0].title === visible.title)) {
    throw new Error('Unexpected pilot data');
  }

  return result;
}

export function readPilot(db, pin, company = 'north') {
  if (company !== 'north' && company !== 'cedar') {
    throw new Error('Unknown fictional company');
  }

  return checkedOverview(db, project(pin, company === 'cedar'));
}

export async function verifyPilot(db, pin) {
  const first = project(pin);
  const second = project(pin, true);
  await checkedOverview(db, first);
  await checkedOverview(db, second);

  for (const [own, other] of [[first, second], [second, first]]) {
    if (await reader(db, own.membership.identityId)(other.membership.agreementId)) {
      throw new Error('Pilot isolation failed');
    }
  }
}
