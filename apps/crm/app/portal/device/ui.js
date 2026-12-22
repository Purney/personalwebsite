import { randomBytes } from 'node:crypto';
import { screen } from '../../../../../packages/crm/server/http.js';
import { escape } from '../../guidance.js';

const script = `
let invitationLink;
const direct = location.hash.startsWith('#join=');
const prefix = direct ? '#join=' : '#activate=';

if (location.hash.startsWith(prefix)) {
  invitationLink = location.hash.slice(prefix.length);
  history.replaceState(null, '', location.pathname + '#activate');
}

const returning = document.getElementById('returning');

if (location.hash === '#activate' && returning) {
  const linked = /^[a-f0-9]{64}$/.test(invitationLink);
  document.getElementById('linked').hidden = !linked || direct;
  document.getElementById('activate').open = !linked;

  if (linked) {
    document.querySelector('#activate summary').textContent = 'Enter details manually';
  }
} else if (returning) {
  returning.hidden = false;
  document.getElementById('back').hidden = true;
}

const statusLine = document.querySelector('#status');
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if (appleMobile && returning) {
  document.getElementById('passkey-guide').textContent =
    'Save your passkey in Apple Passwords and confirm with Face ID, Touch ID or your device passcode. For Microsoft Authenticator, use the password option below.';
}

const reveal = (id) => {
  for (const item of document.querySelectorAll('[data-step]')) {
    item.hidden = item.id !== id;
  }

  statusLine.textContent = '';
  document.getElementById(id).focus();
};

if (direct && /^[a-f0-9]{64}$/.test(invitationLink) && document.getElementById('choose')) {
  reveal('choose');
}

async function call(payload) {
  const response = await fetch('/portal/device', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), redirect: 'error',
  });

  if (!response.ok) {
    throw new Error();
  }

  return response.json();
}

async function run(input) {
  if (direct && invitationLink && ['register', 'otp'].includes(input.action)) {
    const setup = await call({ action: 'setup', link: invitationLink });
    if (setup.verify) {
      invitationLink = undefined;
      reveal('verify');
      document.querySelector('#verify input').focus();
      return;
    }

    if (!setup.choose) {
      throw new Error();
    }
  }

  let result = await call(input);

  if (result.options) {
    const login = input.action === 'authenticate';
    let credential;
    try {
      credential = login
        ? await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(result.options) })
        : await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(result.options) });
    } catch {
      if (login) {
        statusLine.textContent = 'Passkey sign-in didn’t finish. Choose the password manager where you saved your passkey.';
      } else if (input.action === 'verify-change') {
        statusLine.textContent = 'No passkey was added. Request a new code and choose a compatible password manager.';
      } else if (direct && invitationLink) {
        statusLine.textContent = appleMobile
          ? 'Passkey setup didn’t finish. Try again with Apple Passwords, or use Microsoft Authenticator for six-digit codes below.'
          : 'Passkey setup didn’t finish. Try another password manager or use the authenticator app option below.';
      } else {
        statusLine.textContent = 'Passkey setup didn’t finish. Reopen your invitation to restart verification and choose a different sign-in method.';
      }

      statusLine.focus();
      return;
    }

    result = await call({ action: login ? 'assert' : 'attest', response: credential.toJSON() });
  }

  if (result.change) {
    document.getElementById('security').hidden = false;
    document.getElementById('purpose').textContent = result.change;
    document.querySelector('#security input').focus();
  } else if (result.verify) {
    invitationLink = undefined;
    reveal('verify');
    document.querySelector('#verify input').focus();
  } else if (result.name || result.choose) {
    document.getElementById('back').hidden = false;
    reveal('choose');
  } else if (result.qr) {
    document.querySelector('#qr').src = result.qr;
    document.querySelector('#secret').textContent = result.secret;
    reveal('otp');
  } else {
    location.replace('/portal');
  }
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.dataset.task) {
    return;
  }

  event.preventDefault();
  const action = form.dataset.task;
  const inputs = Object.fromEntries(new FormData(form));
  const buttons = document.querySelectorAll('[data-task] button');
  buttons.forEach((button) => { button.disabled = true; });
  statusLine.textContent = 'Please wait…';

  try {
    if (action === 'linked') {
      await run({ action: 'setup', link: invitationLink });
    } else {
      await run({ ...inputs, action });
    }
  } catch {
    if (action === 'linked') {
      statusLine.textContent = 'We couldn’t start setup. Open your newest invitation or enter the details manually. If it has expired, contact William.';
    } else if (action === 'verify-change') {
      statusLine.textContent = 'The change was not confirmed. Sign in again and request a new code.';
    } else if (direct && invitationLink && ['register', 'otp'].includes(action)) {
      statusLine.textContent = 'Setup didn’t finish. Try again using your latest invitation. If it has expired, contact William.';
    } else {
      statusLine.textContent = action === 'authenticate' || action === 'register' || action === 'add'
        ? 'Passkey not confirmed. Use a current browser and check your device. Restart setup if needed.'
        : 'Unable to complete this step. Check your details or restart setup. For account changes, sign in again first.';
    }

    statusLine.focus();
  } finally {
    form.reset();
    buttons.forEach((button) => { button.disabled = false; });
  }
});

window.addEventListener('hashchange', () => {
  if (returning && /^#(join=|activate(?:=|$))/.test(location.hash)) {
    location.reload();
  }
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    location.reload();
  }
});
`;

function task(action, label, content = '') {
  return '<form method="post" action="/portal/device" data-task="' + action + '">' + content +
    '<button>' + label + '</button></form>';
}

const code = '<label>Authenticator code<input name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" required></label>';

function entry() {
  const activate =
    task('setup', 'Verify my email', '<label>Invited work email<input name="email" type="email" autocomplete="email" required></label>' +
      '<label>Invitation code<input type="password" name="code" autocomplete="one-time-code" required></label>');

  return `<section id="start" tabindex="-1" data-step>
    <div id="linked" hidden><h2>Activate your portal</h2>
    <p>We’ll send an eight-digit code to the email address that received your invitation.</p>
    ${task('linked', 'Send verification code')}</div>
    <details id="activate"><summary>First visit? Activate your invitation</summary>
    <p>Open <strong>Activate your portal</strong> in your latest welcome email to set up your account, or enter your invitation details below.</p>
    ${activate}</details>
    <div id="returning" hidden><h2>Already registered?</h2>
    ${task('authenticate', 'Sign in with a saved passkey')}
    <details><summary>Use password and authenticator</summary>
    ${task('password', 'Sign in', '<label>Work email<input name="email" type="email" autocomplete="username" required></label>' +
      '<label>Password<input type="password" name="password" autocomplete="current-password" required></label>' + code)}</details></div>
    <details><summary>Lost access?</summary><p>Contact William for an independent identity check. Never share passwords or codes.</p>
    <a href="mailto:hello@william-purnell.com">Get help</a></details></section>
    <section id="verify" tabindex="-1" data-step hidden><h2>Check your inbox</h2>
    <p>Enter the code within five minutes. Keep this tab open while you check your email.</p>
    ${task('verify', 'Continue', '<label>Eight-digit email code<input name="code" inputmode="numeric" pattern="[0-9]{8}" autocomplete="one-time-code" required></label>')}</section>
    <section id="choose" tabindex="-1" data-step hidden><h2>Set up your<br><em>account.</em></h2>
    <p id="passkey-guide">Create a passkey using your face, fingerprint or device PIN. You’ll use it to sign in next time.</p>
    ${task('register', 'Create a passkey')}<details><summary>Prefer an authenticator app?</summary>
    <p>Use a password and a six-digit code from Microsoft Authenticator or another authenticator app.</p>
    ${task('otp', 'Set up password and authenticator')}</details></section>
    <section id="otp" tabindex="-1" data-step hidden><h2>Connect your authenticator</h2>
    <p>Scan the QR code with your authenticator app. On the same phone, choose <strong>Show setup key</strong> and enter it manually in the app. Finish within five minutes.</p>
    <img id="qr" alt="Authenticator setup QR code" style="max-width:100%">
    <details><summary>Show setup key</summary><code id="secret"></code></details>
    ${task('confirm', 'Save sign-in details', '<label>New password (15–256 characters)<input type="password" name="password" autocomplete="new-password" minlength="15" maxlength="256" required></label>' + code)}</section>
    <p><a id="back" href="/portal/device">Already registered? Sign in</a></p>`;
}

function controls(current) {
  const devices = current.user.devices || [];
  const items = devices.map(({ id, created }, index) =>
    '<li>Passkey ' + (index + 1) + ' · ' + new Date(created).toISOString().slice(0, 10) +
    (current.device === id ? ' · Used now' : task('remove', 'Remove passkey ' + (index + 1),
      '<input type="hidden" name="id" value="' + escape(id) + '">')) + '</li>');

  return task('logout', 'Sign out') + '<details><summary>Manage sign-in</summary>' +
    '<p>Changes require a sign-in within the last five minutes and an email code. Confirming signs you out everywhere.</p>' +
    '<section id="security" hidden><h2>Check your inbox</h2><p>Enter your code to <strong id="purpose"></strong>.</p>' +
    task('verify-change', 'Confirm change', '<label>Eight-digit email code<input name="code" inputmode="numeric" pattern="[0-9]{8}" autocomplete="one-time-code" required></label>') +
    '<a href="/portal">Cancel</a></section>' +
    '<ul>' + items.join('') + '</ul>' + (devices.length < 5 ? task('add', 'Add a passkey') : '') +
    task('revoke', 'Sign out on all devices') + '</details>';
}

export function devicePage(current, panel) {
  const nonce = randomBytes(18).toString('base64');
  const html = `<style>
    [data-task] input{display:block;background:var(--ink);color:var(--paper);width:100%;margin:.5rem 0 1rem;padding:.7rem;border:1px solid #8395ae;border-radius:.55rem}
    .portal [data-task] button{margin:.4rem 0}
    .focus{padding:clamp(1.25rem,4vw,2.25rem);border:1px solid var(--line);background:linear-gradient(125deg,#0a2030,#10162b 70%);margin:1rem 0}
    .focus h2{font-size:clamp(1.65rem,4vw,2.5rem);letter-spacing:-.045em;margin:.25rem 0 1rem}.focus a{display:inline-block}
    .portal main>div>section{margin-bottom:1.6rem;overflow-wrap:anywhere}
    .portal main>div>section:not(.focus){border-top:1px solid var(--line);padding-top:.5rem}
    .portal main>div form:not([data-task]){margin:1rem 0}
    .portal main>div form:not([data-task]) button{margin-top:.4rem}
    .portal main ul{padding-inline-start:1.3rem}.portal main li{margin-bottom:.8rem}.portal input:not([type=hidden]),.portal select{display:block;padding:.6rem;margin:.4rem 0;border:1px solid #8295ad;border-radius:.4rem;width:min(32rem,100%)}
    summary{cursor:pointer}#status:empty{display:none}section{min-width:0}
    .entry #back[hidden]{display:none}
    .entry #returning h2{font-size:1rem;letter-spacing:0;margin:1.5rem 0 0}
    .portal main input,.portal main select{background:var(--ink);color:var(--paper)}
    .portal main>div>details{border-top:1px solid var(--line);padding:1rem 0}
    .project-stage{overflow-wrap:anywhere}
    .project-stage ol{display:flex;list-style:none;padding:0;gap:.35rem;margin:.7rem 0 1.4rem}
    .project-stage li{flex:1;color:var(--muted);font-size:.86rem;border-top:3px solid var(--line);padding-top:.45rem}
    .project-stage [aria-current]{color:var(--accent);border-color:currentColor;font-weight:700}
    .portal .privacy-note{display:block;color:var(--muted);font-size:.88rem}
    .portal #requests ul{padding:0;list-style:none}
    .portal #requests li{background:var(--panel);padding:1rem;border-left:2px solid var(--line)}
    .portal #requests summary{min-height:44px}
    .portal #requests li span:not(.privacy-note){display:block;font-size:.9rem;color:var(--muted)}
    .portal .focus form button{width:min(32rem,100%)}
    .portal .focus p:last-child{margin-bottom:0}
    @media(min-width:52rem){
      .portal .setup-grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:2rem}
      .portal .setup-grid .focus{margin:0}
      .portal .setup-grid #requests h2{margin-top:0}
    }
    </style><noscript>Enable JavaScript to use secure sign-in.</noscript>
    <p id="status" tabindex="-1" role="status"></p>
    ${current ? panel + controls(current) : entry()}
    <script nonce="${nonce}">${script}</script>`;
  const response = screen('portal', 200, html, null, Boolean(current));
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'; script-src 'nonce-" + nonce + "'");
  return response;
}
