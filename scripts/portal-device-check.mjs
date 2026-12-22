import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';
import { TOTP } from 'otpauth';
import { nativeAuth, nativeIssuer } from '../packages/crm/server/native-auth.js';
import { deviceRequest, testAccounts } from '../apps/crm/app/portal/device/handler.js';

const server = await MongoMemoryServer.create();
const client = await MongoClient.connect(server.getUri());
const browser = await chromium.launch({ channel: 'chrome' });

try {
  const accounts = testAccounts({ PORTAL_TEST_PIN: 'a'.repeat(64), PORTAL_CEDAR_PIN: 'b'.repeat(64) });

  for (const [name, company, other, width, fallback] of [
    ['north', 'North Quay Studio', 'Cedar Works', 360],
    ['cedar', 'Cedar Works', 'North Quay Studio', 1280],
    ['cedar', 'Cedar Works', 'North Quay Studio', 360, true],
  ]) {
    const db = client.db(fallback ? 'alternative' : 'offline');
    let time = Date.now();
    let active = name;
    const bootstrap = async () => active;
    const auth = nativeAuth(db, { space: 'pilot', accounts, key: 'c'.repeat(64), bootstrap, now: () => time });
    await auth.prepare();
    const services = {
      auth, pilot: true, bootstrap,
      legacy: {
        async logout() {
          active = null;
          return new Response(null, { status: 204 });
        },
      },
      load: async (id) => {
        assert.equal(id, name);
        return { documents: [], milestones: [], tickets: [], inputs: [] };
      },
    };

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
      if (source.url() !== nativeIssuer) {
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
    await click('Set up test login');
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
      await page.getByLabel('Test name').fill(name);
      await page.locator('#start input[name=password]').fill(password);
      await page.locator('#start input[name=code]').fill(app.generate({ timestamp: time }));
      await click('Sign in');
    } else {
      await click('Create a passkey');
      await page.getByText('Go to sign-in').click();
      await click('Sign in with a passkey');
    }

    await page.getByRole('heading', { name: company }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: company }).waitFor();
    assert.equal(await page.getByText(other).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const token = (await context.cookies()).find((item) => item.name === '__Host-device-session').value;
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
