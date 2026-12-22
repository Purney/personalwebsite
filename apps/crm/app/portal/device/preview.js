import { check, digest } from '../../../../../packages/crm/server/commercial.js';
import { nativeIssuer } from '../../../../../packages/crm/server/native-auth.js';

export function previewConfig(env) {
  if (env.VERCEL_ENV !== 'production' || env.PORTAL_LIVE === 'enabled' ||
      env.PORTAL_NATIVE_LIVE === 'enabled' || !env.PORTAL_PREVIEW || !env.CRM_MAILGUN_KEY ||
      !/^[a-f0-9]{64}$/.test(env.PORTAL_NATIVE_KEY?.trim())) {
    return null;
  }

  try {
    const config = JSON.parse(Buffer.from(env.PORTAL_PREVIEW.trim(), 'base64url').toString());
    check(/^[a-f0-9]{64}$/.test(config.grant) && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(config.email));
    return config;
  } catch {
    return null;
  }
}

export function previewAccounts(db, { grant, email, linkDigest, directSetup }, now = Date.now) {
  const table = db.collection('welcome_preview');
  const _id = grant;

  async function invited(code, name) {
    return code === grant && email === name && Boolean(await table.findOne({
      _id, subject: null, expires: { $gt: now() },
    }));
  }

  async function project(id) {
    check(id === _id);
    const row = await table.findOne({ _id, subject: { $type: 'string' } });
    check(row);
    const requests = ['Confirm the project contact', 'Describe the drawing register you use', 'Confirm the sample drawings are ready']
      .map((title, i) => ({ title, status: row.done.includes(i) ? 'submitted' : 'requested', requested: !row.done.includes(i) }));
    return {
      requests, version: digest([_id, row.done]), messages: [], inputs: [], documents: [], tickets: [],
      milestones: [{ title: 'Technical Document Search · Project setup' }], preview: true,
    };
  }

  return {
    invited,
    project,

    async resolveLink(value) {
      check(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) && value === linkDigest);
      return { grant, name: email, direct: directSetup === true };
    },

    async submit(id, fields) {
      const view = await project(id);
      const index = Number(fields.get('index'));
      check(fields.size === 4 && fields.get('action') === 'input' && fields.get('version') === view.version &&
        /^[0-2]$/.test(fields.get('index')) && view.requests[index].requested && fields.get('text')?.trim());
      // Simulate receipt without storing the contents of a sample submission.
      const update = await table.updateOne({ _id, done: { $ne: index } }, { $push: { done: index } });
      check(update.modifiedCount);
    },

    async redeem(code, verified) {
      check(verified.issuer === nativeIssuer && await invited(code, verified.email));
      const result = await table.updateOne({ _id, subject: null, expires: { $gt: now() } },
        { $set: { subject: verified.subject, done: [] } });
      check(result.modifiedCount);
    },

    async identity(issuer, subject) {
      check(issuer === nativeIssuer && typeof subject === 'string' && subject);
      return await table.findOne({ _id, subject }) ? { active: true, _id, email } : null;
    },

    async recordLogin(id) {
      check(id === _id);
      await table.updateOne({ _id }, { $set: { lastLogin: now() } });
    },
  };
}
