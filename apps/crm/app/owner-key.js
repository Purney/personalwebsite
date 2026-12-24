import { randomBytes } from 'node:crypto';
import { screen } from './screen.js';

const actions = {
  register: ['Create owner passkey', 'Save a passkey on a trusted device. You’ll use it after Google sign-in whenever Google skips the second step.'],
  verify: ['Verify with owner passkey', 'Google confirmed your account. Use your saved owner passkey to complete sign-in.'],
  remove: ['Remove owner passkey', 'Your owner passkey is registered. Removing it ends access for sessions that used it. You’ll need Google two-step verification to sign in again.'],
};

export async function ownerKeyPage(state) {
  const nonce = randomBytes(24).toString('base64');
  const [label, description] = actions[state.mode];
  const page = screen('crm', 200, state.next ? 'Confirm this sensitive action with your registered owner passkey.' : description);
  const payload = JSON.stringify(state).replaceAll('<', '\\u003c');
  const controls = `<button id="action">${label}</button>
<p role="status"></p><a href="/crm">${state.mode === 'verify' ? 'Restart sign-in' : 'Return to workspace'}</a>
<script nonce="${nonce}">
const { mode, options, key, next } = ${payload};
const button = document.querySelector('#action');
const message = document.querySelector('[role=status]');

button.addEventListener('click', async () => {
  if (mode === 'remove' && !confirm('Remove the owner passkey and revoke access for sessions using it?')) {
    return;
  }

  button.disabled = true;
  message.textContent = 'Waiting for verification…';
  let submitted = false;

  try {
    let payload = { remove: key };

    if (mode === 'verify') {
      payload = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) });
    } else if (mode === 'register') {
      payload = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) });
    }

    submitted = true;
    const result = await fetch('/crm?security=' + (mode === 'verify' ? 'verify' : 'manage'), {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (result.status !== 204) {
      throw new Error();
    }

    if (mode === 'verify') {
      location.replace(next ? '/crm?' + next : '/crm');
      return;
    }

    button.hidden = true;
    message.textContent = mode === 'register' ? 'Owner passkey saved. You can now use it after Google sign-in.' : 'Owner passkey removed.';
  } catch {
    button.disabled = submitted;
    message.textContent = submitted ? 'Verification failed or expired. Restart from the workspace.' :
      'Passkey verification didn’t finish. Retry with your device or password manager in an up-to-date browser.';
  }
});
</script>`;

  page.headers.set('Content-Security-Policy', page.headers.get('Content-Security-Policy') +
    "; connect-src 'self'; script-src 'nonce-" + nonce + "'");
  return new Response((await page.text()).replace('</main>', controls + '</main>'), { headers: page.headers });
}
