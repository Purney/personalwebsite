import { randomBytes } from 'node:crypto';
import { escape } from './guidance.js';
import { screen } from './screen.js';

function devices(list) {
  if (!list.length) {
    return '';
  }

  const date = (at) => new Date(at).toLocaleDateString('en-GB', { timeZone: 'Europe/London' });
  return '<h2>Saved owner passkeys</h2>' + list.map((item) =>
    `<section><strong>${escape(item.label)}</strong> · ${escape(item.key.slice(-6))}
      <p>${item.created ? 'Added ' + date(item.created) + ' · ' : ''}${item.lastUsed ? 'Last used ' + date(item.lastUsed) : 'No recorded use'}</p>
      ${item.current ? '<p>In use for this session. Sign in with another key or Google MFA to remove it.</p>' :
        '<button type="button" data-remove="' + escape(item.key) + '">Remove ' + escape(item.label) + '</button>'}</section>`
  ).join('') + '<p>Removing a passkey signs out every session using that key, including synced copies.</p>';
}

export async function ownerKeyPage(state) {
  const nonce = randomBytes(24).toString('base64');
  const { mode, options, next, list = [] } = state;
  const direct = mode === 'direct';
  const register = mode === 'register';
  const setup = mode === 'setup';
  const description = setup ? 'Google confirmed your owner account. Create a passkey with Windows Hello on this computer, then approve it locally. This page has no access to CRM records.' : direct ? state.message :
    register ? 'Add Windows Hello on this computer or choose another device to save a passkey on your iPhone.' :
      next ? 'Confirm this action with your owner passkey.' : 'Complete sign-in with a registered owner passkey.';
  const payload = JSON.stringify({ mode, options, next }).replaceAll('<', '\\u003c');
  const label = direct ? 'Sign in with passkey' : register || setup ? 'Create owner passkey' : 'Verify with owner passkey';
  const controls = `${register && options ? '<label>Passkey name (optional)<input name="code" id="label" maxlength="48" autocomplete="off" placeholder="Office PC or iPhone"></label>' : ''}
${register && !options ? '<p>Remove an unused key to add another.</p>' : '<button id="action">' + label + '</button>'}
<p role="status"></p>
${direct ? '<form method="post" action="/crm/auth/start?setup=desktop"><button>Set up first passkey</button></form>' :
    setup ? `<section id="pair" hidden><h2>Approve this key on your PC</h2>
    <p>Open <strong>Approve first CRM passkey.cmd</strong> in your website project folder. Paste this reference into the window within ten minutes and press Enter.</p>
    <code id="reference"></code><p>Use only a reference you generated yourself. Keep it private.</p>
    <a href="/crm">Approval complete · return to sign in</a></section><p><a href="/crm">Cancel setup</a></p>` :
    devices(list) + '<a href="/crm">Return to workspace</a>'}
${register ? '<p><a href="/crm?security=manage">Refresh list or add another passkey</a></p>' : ''}
<script nonce="${nonce}">
const { mode, options, next } = ${payload};
const message = document.querySelector('[role=status]');

async function act(button) {
  const remove = button.dataset.remove;

  if (remove && !confirm('Revoke this passkey and sign out all its sessions?')) {
    return;
  }

  const label = document.querySelector('#label')?.value.trim();
  button.disabled = true;
  message.textContent = 'Waiting for verification…';
  let submitted = false;

  try {
    let payload = { remove };
    const signingIn = mode === 'direct' || mode === 'verify';

    if (signingIn) {
      let challenge = options;

      if (mode === 'direct') {
        const start = await fetch('/crm?security=signin', {
          method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: '{}',
        });

        if (!start.ok) {
          throw new Error();
        }

        challenge = await start.json();
      }

      const credential = await navigator.credentials.get({
        publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(challenge),
      });
      payload = credential.toJSON();
    } else if (!remove) {
      const credential = await navigator.credentials.create({
        publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
      });
      payload = { ...credential.toJSON(), label: label || 'Owner passkey' };
    }

    submitted = true;
    const result = await fetch('/crm?security=' + (signingIn ? 'verify' : mode === 'setup' ? 'setup' : 'manage'), {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (mode === 'setup' && result.status === 200) {
      const data = await result.json();
      document.querySelector('#reference').textContent = data.reference;
      document.querySelector('#pair').hidden = false;
      button.hidden = true;
      message.textContent = 'Passkey created. Local approval required before sign-in.';
      return;
    }

    if (result.status !== 204) {
      throw new Error();
    }

    if (signingIn) {
      location.replace(next ? '/crm?' + next : '/crm');
      return;
    }

    if (remove) {
      button.closest('section').remove();
      message.textContent = 'Owner passkey removed.';
    } else {
      button.hidden = true;
      message.textContent = 'Owner passkey saved. You can now sign in directly.';
    }
  } catch {
    button.disabled = submitted && mode !== 'direct';
    message.textContent = mode === 'direct' ?
      'Sign-in didn’t finish. Use your CRM owner passkey or choose Set up first passkey.' :
      submitted ? 'Verification failed or expired. Restart from the workspace.' :
        'Passkey verification didn’t finish. Retry with your device or password manager in an up-to-date browser.';
  }
}

for (const button of document.querySelectorAll('#action, [data-remove]')) {
  button.addEventListener('click', () => act(button));
}
</script>`;
  const page = screen('crm', 200, description, direct ? 'start' : undefined, null, controls);

  page.headers.set('Content-Security-Policy', page.headers.get('Content-Security-Policy') +
    "; connect-src 'self'; script-src 'nonce-" + nonce + "'");
  return page;
}
