import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function key() {
  const value = process.env.CRM_PRIVATE_FIELDS_KEY?.trim();

  if (!/^[0-9a-f]{64}$/.test(value) || value === process.env.CRM_BACS_KEY?.trim()) {
    throw new Error('Private field key unavailable');
  }

  return Buffer.from(value, 'hex');
}

function context(id, path) {
  return Buffer.from(JSON.stringify(['crm-private-v1', id, ...path]));
}

export function protect(db, id, path, value) {
  if (value == null || value === '') {
    return value;
  }

  if (value?.sealed === 1) {
    // Check the tag and context before retaining a previously encrypted field.
    reveal(id, path, value);
    return value;
  }

  if (db.databaseName !== 'crm_records_production' && !process.env.CRM_PRIVATE_FIELDS_KEY) {
    return value;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(context(id, path));
  const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);

  return { sealed: 1, payload: Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64') };
}

export function reveal(id, path, value) {
  if (value == null || typeof value !== 'object' || !Object.hasOwn(value, 'sealed')) {
    return value;
  }

  const bytes = Buffer.from(value.payload, 'base64');

  if (value.sealed !== 1 || bytes.length < 29 || bytes.toString('base64') !== value.payload) {
    throw new Error('Invalid private field');
  }

  const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
  decipher.setAAD(context(id, path));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
}

function mapTicket(ticket, transform) {
  const prefix = ['ticket', ticket.ref, ticket.client || null, ticket.at];
  const result = { ...ticket, title: transform([...prefix, 'title'], ticket.title) };

  if (ticket.resolution) {
    result.resolution = transform([...prefix, 'resolution'], ticket.resolution);
  }

  if (ticket.conversation) {
    result.conversation = ticket.conversation.map((entry, index) => ({
      ...entry, text: transform([...prefix, index, entry.at, entry.author], entry.text),
    }));
  }

  return result;
}

export function protectTicket(db, id, ticket) {
  return mapTicket(ticket, (path, value) => protect(db, id, path, value));
}

export function clientTicket(id, ticket) {
  const { title, status, conversation } = mapTicket(ticket, (path, value) => reveal(id, path, value));
  return { title, status, conversation };
}

function mapProject(project, transform) {
  const result = { ...project };

  if (project.inputs) {
    result.inputs = project.inputs.map((item, index) => item.clientNote ? {
      ...item, clientNote: transform(['input', index], item.clientNote),
    } : item);
  }

  if (project.tickets) {
    result.tickets = project.tickets.map((item) => mapTicket(item, transform));
  }

  if (project.review?.notes) {
    result.review = { ...project.review, notes: transform(['review'], project.review.notes) };
  }

  if (project.milestones) {
    result.milestones = project.milestones.map((item) => item.notes ? {
      ...item, notes: transform(['milestone', item.version], item.notes),
    } : item);
  }

  return result;
}

export function protectProject(db, id, project) {
  return mapProject(project, (path, value) => protect(db, id, path, value));
}

export function ownerProject(id, project) {
  return mapProject(project, (path, value) => reveal(id, path, value));
}
