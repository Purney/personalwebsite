import { check, day, digest, settled } from './commercial.js';

export function eligibility(deal, company) {
  check(settled(deal, 'deposit') && deal.signature?.signer === deal.contact && company);
  return {
    _id: digest([company, deal.id, deal.contact]).slice(0, 32),
    companyId: digest(company).slice(0, 32), agreementId: digest(deal.id).slice(0, 32),
    email: deal.contact, status: 'eligible', serviceEndsAt: null, depositVerified: true,
  };
}

export function invite(deal, company, now) {
  check(!deal.member && (!deal.invite || deal.invite.expires <= now));
  deal.invite = { ...eligibility(deal, company), expires: now + day };
}

export function activate(deal, identity, now) {
  const grant = deal.invite;
  check(grant && !deal.member && settled(deal, 'deposit') && grant.expires > now &&
    identity.email === grant.email && identity.passkey === true && identity.verified === true &&
    identity.recovery === true && grant.agreementId === digest(deal.id).slice(0, 32));
  deal.member = { agreement: grant.agreementId, company: grant.companyId, activated: now };
  const inputs = deal.offer === 'detail'
    ? ['Issue sheet', 'Drawing register', 'Sample PDFs', 'Title blocks', 'Folder pattern', 'Revision rules', 'Permissions', 'Search terms']
    : ['Workflow map', 'Approved job sample', 'Field mapping', 'Permissions'];
  deal.inputs = inputs.map((title) => ({ title, status: 'requested', owner: deal.contact, due: now + 2 * day }));
  delete deal.invite;
}

export function readiness(deal, now) {
  check(deal.member && settled(deal, 'deposit') && deal.folder && !deal.ready &&
    deal.inputs.length && deal.inputs.every((item) => item.status === 'approved' ||
      (item.status === 'waived' && item.reason?.trim())));
  deal.ready = { at: now, acceptance: deal.terms.acceptance, target: deal.offer === 'detail' ? now + 42 * day : null };
}

export function restricted(file, parent, owner) {
  check(file?.trashed === false && file.parents?.length === 1 && file.parents[0] === parent &&
    !file.shortcutDetails && file.permissions?.length === 1 && file.permissions[0].type === 'user' &&
    file.permissions[0].role === 'owner' && file.permissions[0].emailAddress === owner);
  return file.id;
}

// My Drive only. Do not grant direct client access or follow a shortcut.
export function workspaceDrive(token, owner, root, request = fetch) {
  check(token && owner && root);

  async function api(path, body) {
    const result = await request('https://www.googleapis.com/drive/v3/files' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

    check(result.ok);
    return result;
  }

  async function inspect(id, parent) {
    check(/^[a-zA-Z0-9_-]+$/.test(id));
    const file = await (await api('/' + id + '?fields=id,parents,trashed,shortcutDetails,permissions(type,role,emailAddress)')).json();
    check(restricted(file, parent, owner) === id);
    return id;
  }

  return {
    async create(grant) {
      check(grant.depositVerified && /^[a-f0-9]{32}$/.test(grant.agreementId));
      const folder = await (await api('', {
        parents: [root], name: grant.agreementId, mimeType: 'application/vnd.google-apps.folder',
      })).json();
      return inspect(folder.id, root);
    },
    async download(ref, authorise) {
      check(await authorise(ref.companyId, ref.agreementId, ref.documentId));
      await inspect(ref.folder, root);
      await inspect(ref.file, ref.folder);
      check(await authorise(ref.companyId, ref.agreementId, ref.documentId));
      const response = await api('/' + ref.file + '?alt=media');
      return new Response(response.body, { headers: {
        'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment',
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      } });
    },
  };
}
