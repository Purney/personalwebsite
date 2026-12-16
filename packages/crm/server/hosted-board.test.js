// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { ownerRoutes } from '../../../apps/crm/app/workspace.js';
import { meetingBoard } from '../../../apps/crm/preview/meetings.js';
import { verifyRehearsalAccess } from '../../../apps/crm/preview/rehearsal-access.mjs';

it('checks the authenticated rehearsal identity and rejects additional privileges before writes', async () => {
  const role = { role: 'readWrite', db: 'crm_rehearsal' };
  const user = { user: 'crm_rehearsal_runtime', db: 'admin' };
  const authInfo = { authenticatedUsers: [user], authenticatedUserRoles: [role] };
  const options = { srvHost: 'example.invalid', tls: true };
  const db = {
    databaseName: role.db,
    client: { options },
    command: vi.fn().mockResolvedValue({ authInfo }),
  };

  await expect(verifyRehearsalAccess(db)).resolves.toBeUndefined();
  expect(db.command).toHaveBeenCalledWith({ connectionStatus: 1 });

  for (const roles of [[], [role, role], [{ ...role, db: 'other' }], [{ ...role, role: 'dbOwner' }]]) {
    authInfo.authenticatedUserRoles = roles;
    await expect(verifyRehearsalAccess(db)).rejects.toThrow('permissions');
  }

  authInfo.authenticatedUserRoles = [role];
  user.user = 'other';
  await expect(verifyRehearsalAccess(db)).rejects.toThrow('permissions');
  options.tlsInsecure = true;
  await expect(verifyRehearsalAccess(db)).rejects.toThrow('Dedicated');
});

it('shows a read-only customer journey without any database or provider dependency', async () => {
  const url = 'https://www.william-purnell.com/crm?meeting=demo-call-1&host=www.william-purnell.com';
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const records = vi.fn();
  const handle = ownerRoutes(auth, records, false, true);

  expect(await (await handle(new Request(url))).text()).not.toContain('Asha Bell');
  const html = await (await handle(new Request(url))).text();
  expect(html).toContain('£3,100.00');
  expect(html).toContain('35 of 120 minutes left');
  expect(html.match(/<form/g)).toHaveLength(1);
  expect(html).not.toMatch(/work-revise|href="\/pipeline\/|name="revision"/);
  expect((await handle(new Request(url + '&work=demo-call-1'))).status).toBe(404);
  expect((await ownerRoutes(auth, records)(new Request(url))).status).toBe(404);
  expect(records).not.toHaveBeenCalled();
});

it('gates editable examples by owner, demo mode, origin and exact route', async () => {
  const url = 'https://www.william-purnell.com/crm?work=demo-call-1&host=www.william-purnell.com';
  const auth = { resolveOwner: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('owner') };
  const records = vi.fn();
  const change = vi.fn().mockResolvedValue(303);
  const connect = vi.fn(() => ({ read: meetingBoard, change }));
  const handle = ownerRoutes(auth, records, false, true, connect);

  expect(await (await handle(new Request(url))).text()).not.toContain('Asha Bell');
  expect((await ownerRoutes(auth, records, false, false, connect)(new Request(url))).status).toBe(404);
  expect((await handle(new Request(url + '&work=other'))).status).toBe(404);
  expect(connect).not.toHaveBeenCalled();

  const html = await (await handle(new Request(url))).text();
  expect(html).toContain('action="/crm?work=demo-call-1"');
  expect(html).not.toContain('href="/pipeline/');
  const post = (origin) => handle(new Request(url, {
    method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded', 'content-length': '30' },
    body: 'revision=1&action=approveNotes',
  }));

  expect((await post('https://other.example')).status).toBe(403);
  expect((await post('https://www.william-purnell.com')).status).toBe(303);
  expect(change).toHaveBeenCalledOnce();
  expect(records).not.toHaveBeenCalled();
});
