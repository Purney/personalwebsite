import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';
import { TOTP } from 'otpauth';
import { nativeAuth, nativeIssuer } from '../packages/crm/server/native-auth.js';
import { deviceRequest } from '../apps/crm/app/portal/device/handler.js';

const server = await MongoMemoryServer.create();
const client = await MongoClient.connect(server.getUri());
const browser = await chromium.launch({ channel: 'chrome' });

try {
  for (const [name, company, other, width, fallback] of [
    ['north', 'North Quay Studio', 'Cedar Works', 360],
    ['cedar', 'Cedar Works', 'North Quay Studio', 1280],
    ['cedar', 'Cedar Works', 'North Quay Studio', 360, true],
  ]) {
    const db = client.db(fallback ? 'alternative' : 'offline');
    let time = Date.now();
    const email = name + '@example.invalid';
    const code = name[0].repeat(22);
    let proof;
    const { invitationDigest } = await import('../packages/crm/server/invitations.js');
    const { previewAccounts } = await import('../apps/crm/app/portal/device/preview.js');
    const grant = invitationDigest(code);
    await db.collection('welcome_preview').insertOne({ _id: grant, expires: time + 86400000 });
    const accounts = previewAccounts(db, { grant, email }, () => time);
    const auth = nativeAuth(db, { space: 'preview', accounts, key: 'c'.repeat(64), now: () => time,
      send: async (to, subject, text) => {
        assert.equal(to, email);
        proof = text.match(/[0-9]{8}/)[0];
      },
    });
    await auth.prepare();
    const services = { auth, preview: true, accounts };

    const context = await browser.newContext({ viewport: { width, height: 840 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => { console.error(error.message); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    } });

    await context.route('**/*', async (route) => {
      const source = route.request();
      if (![nativeIssuer, new URL(nativeIssuer).origin + '/portal'].includes(source.url())) {
        return route.abort();
      }

      const request = new Request(nativeIssuer, { method: source.method(),
        headers: await source.allHeaders(), body: source.postData() });
      const response = await deviceRequest(request, services);
      const headers = Object.fromEntries(response.headers);
      delete headers['set-cookie'];

      for (const value of response.headers.getSetCookie()) {
        assert.match(value, /Path=\/; HttpOnly; Secure; SameSite=Strict/);
        const [key, token] = value.split(';')[0].split('=');
        await context.addCookies([{ url: nativeIssuer.split('/portal')[0] + '/', name: key, value: token,
          secure: true, httpOnly: true, sameSite: 'Strict' }]);
      }

      await route.fulfill({ status: response.status, headers, body: await response.text() });
    });

    const click = (label) => page.getByRole('button', { name: label, exact: true }).click();
    await page.goto(nativeIssuer);
    await page.getByText('Activate your invitation').click();
    await page.getByLabel('Invited work email').fill(email);
    await page.getByLabel('Invitation code').fill(code);
    await click('Verify my email');
    await page.getByLabel('Eight-digit email code').waitFor();
    await page.getByLabel('Eight-digit email code').fill(proof);
    await click('Continue');
    if (fallback) {
      const password = 'offline test password only';
      await page.getByText('Prefer an authenticator app?').click();
      await click('Set up password and authenticator');
      await page.getByText('Show setup key').click();
      const app = new TOTP({ secret: await page.locator('#secret').textContent() });
      await page.locator('#otp input[name=password]').fill(password);
      await page.locator('#otp input[name=code]').fill(app.generate({ timestamp: time }));
      await click('Save sign-in details');
      await page.getByText('Go to sign-in').click();
      time += 30000;
      await page.getByText('Use password and authenticator').click();
      await page.getByLabel('Work email', { exact: true }).fill(email);
      await page.locator('#start input[name=password]').fill(password);
      await page.locator('#returning input[name=code]').fill(app.generate({ timestamp: time }));
      await click('Sign in');
    } else {
      await click('Create a passkey');
      await page.getByText('Go to sign-in').click();
      await click('Sign in with a passkey');
    }

    await page.getByRole('heading', { name: 'Confirm the project contact' }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'Confirm the project contact' }).waitFor();
    assert.equal(await page.getByText(other).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const token = (await context.cookies()).find((item) => item.name === '__Host-device-session').value;
    assert.equal((await auth.session(token)).member, grant);
    await click('Sign out');
    await page.getByText('Sign in with a passkey').waitFor();
    assert.equal(await auth.session(token), null);
    await context.close();
    console.log(company, width, fallback ? 'authenticator' : 'passkey', 'enrolment, reload, isolation and logout passed');
  }
} finally {
  await browser.close();
  await client.close();
  await server.stop();
}
