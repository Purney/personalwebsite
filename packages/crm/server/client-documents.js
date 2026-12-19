import { createHash, randomBytes } from 'node:crypto';
import { check, digest } from './commercial.js';
import { restricted } from './files.js';
import { googleSession, inspectFolder } from './workspace-sync.js';
import { clientMode, clientView, persist } from './client-area.js';
import { boundedBytes } from './recording-review.js';
import { projectVersion } from './live-project.js';

const owner = 'hello@william-purnell.com';
const files = 'https://www.googleapis.com/drive/v3/files/';
const limit = 3000000;

function sha(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function folders(api, row, env) {
  const p = row.project;
  check(p.driveChecked && row.quote.id);
  await inspectFolder(api, env.CRM_DRIVE_ROOT, env.CRM_DRIVE_PARENT, 'CRM Client Files');
  await inspectFolder(api, p.driveId, env.CRM_DRIVE_ROOT, 'Client ' + digest(row.quote.id).slice(0, 24));
}

async function inspect(api, project, entry) {
  check(/^[A-Za-z0-9_-]{1,180}$/.test(entry.file));
  const file = await api(files + entry.file +
    '?fields=id,parents,trashed,shortcutDetails,permissions(type,role,emailAddress),mimeType,size,sha256Checksum');
  check(restricted(file, project.driveId, owner) === entry.file && file.mimeType === 'application/pdf' &&
    Number(file.size) === entry.size && entry.size <= limit && file.sha256Checksum === entry.sha);
}

export async function publishPdf(db, actor, id, request, env = process.env) {
  check(actor && clientMode(env) && env.CRM_WORKSPACE_SYNC === 'true');
  const bytes = await boundedBytes(request.body, limit + 8000);
  const form = await new Response(bytes, {
    headers: { 'Content-Type': request.headers.get('content-type') },
  }).formData();
  const pdf = form.get('pdf');
  const label = form.get('label')?.trim();
  check(form.get('confirmed') === 'yes' && label && label.length <= 100 && !/[\x00-\x1f<>@/\\]/.test(label));
  check(pdf?.type === 'application/pdf' && pdf.size <= limit);
  const content = Buffer.from(await pdf.arrayBuffer());
  check(content.subarray(0, 5).toString() === '%PDF-');
  const rows = db.collection('opportunities');
  const row = await rows.findOne({ _id: id });
  const member = row.project.member.id;
  check(!clientView(row, member, Date.now()).documentsOnly && projectVersion(row) === form.get('version') &&
    (row.project.downloads || []).length < 60);
  const api = await googleSession(env);
  await folders(api, row, env);
  const ref = randomBytes(16).toString('hex');
  const file = await api.uploadPdf(row.project.driveId, ref, content);
  const entry = { file, label, member, ref, size: pdf.size, sha: sha(content) };
  await inspect(api, row.project, entry);

  await db.client.withSession((session) => session.withTransaction(async () => {
    const current = await rows.findOne({ _id: id }, { session });
    check(projectVersion(current) === form.get('version') && !clientView(current, member, Date.now()).documentsOnly &&
      current.project.driveId === row.project.driveId);
    current.project.downloads ??= [];
    current.project.downloads.push(entry);
    await persist(db, current, actor, 'publish-pdf', session);
  }));
}

export async function downloadPdf(db, resolve, ref, env = process.env, connect = googleSession) {
  check(clientMode(env) && env.CRM_WORKSPACE_SYNC === 'true' && /^[a-f0-9]{32}$/.test(ref));
  const member = await resolve();
  check(member);
  const lookup = async () => {
    const row = await db.collection('opportunities').findOne({ 'project.member.id': member });
    clientView(row, member, Date.now());
    const entry = row.project.downloads?.find((item) => item.ref === ref && item.member === member);
    check(entry);
    return { row, entry };
  };

  const { row, entry } = await lookup();
  const api = await connect(env);
  await folders(api, row, env);
  await inspect(api, row.project, entry);
  const bytes = await boundedBytes(await api.media(entry.file), limit);
  check(sha(bytes) === entry.sha && bytes.length === entry.size);
  await inspect(api, row.project, entry);
  check(await resolve() === member);
  const current = await lookup();
  check(current.row.project.driveId === row.project.driveId && digest(entry) === digest(current.entry));
  await db.collection('audit').insertOne({ actor: member, action: 'download-pdf', reference: row._id, at: new Date() });
  return new Response(bytes, { headers: {
    'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="document.pdf"',
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'",
  } });
}
