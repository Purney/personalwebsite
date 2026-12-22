import { activationKey } from './invitations.js';

const home = 'https://www.william-purnell.com/portal#activate';
const font = "Inter,'Helvetica Neue',Helvetica,Arial,sans-serif";
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"';
const help = 'hello@william-purnell.com';

export function activationUrl(code, recovery = false) {
  return (recovery ? home : home.replace('#activate', '#join')) + '=' + activationKey(code);
}

function portalEmail({ preview, label, heading, emphasis, copy, code, verification, hint, button, url = home }) {
  const size = verification ? 30 : 16;
  const spacing = verification ? 5 : 0.3;
  const action = button ? `<tr><td style="padding-top:26px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td bgcolor="#22D3EE" align="center" style="mso-padding-alt:16px 24px">
        <a href="${url}" style="display:inline-block;padding:16px 24px;font:700 13px/18px ${font};text-transform:uppercase;letter-spacing:1.5px;color:#020617;text-decoration:none">${button} &nbsp;→</a>
      </td>
    </tr></table>
  </td></tr>` : '';

  return `<!doctype html>
<html lang="en-GB"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>${label} | William Purnell</title>
<style>
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url('https://www.william-purnell.com/fonts/inter-latin.woff2') format('woff2')}
@media only screen and (max-width:520px){
  .frame{padding:0!important}.sheet{padding:24px 20px!important}
  h1{font-size:36px!important;line-height:39px!important;letter-spacing:-1.4px!important}
  .key{font-size:${verification ? 26 : 15}px!important;letter-spacing:${verification ? 4 : 0}px!important}
}
</style>
<!--[if mso]><style>td,h1,a{font-family:Arial,sans-serif!important}</style><![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#050A17">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preview}</div>
<table ${table} bgcolor="#050A17"><tr><td class="frame" align="center" style="padding:36px 12px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table ${table} bgcolor="#07111F" style="max-width:600px;border:1px solid #24334B;background-image:radial-gradient(ellipse at 0% 0%,rgba(34,211,238,.10),transparent 48%),radial-gradient(ellipse at 100% 0%,rgba(168,85,247,.15),transparent 50%)">
<tr><td class="sheet" style="padding:36px 20px;padding-inline:clamp(20px,calc(10vw - 32px),44px)">
<table ${table}>
<tr><td style="padding-bottom:25px;border-bottom:1px solid #2B3951;font:700 18px/24px ${font};letter-spacing:.8px;color:#F8FAFC">
  William Purnell<br><span style="font:500 12px/18px ${font};letter-spacing:0;color:#CBD5E1">AI Automation Developer</span>
</td></tr>
<tr><td style="padding:36px 0 14px;font:600 12px/18px ${font};letter-spacing:2.2px;text-transform:uppercase;color:#FBBF24">${label}</td></tr>
<tr><td><h1 style="margin:0;font:600 46px/49px ${font};letter-spacing:-2px;color:#FFFFFF">${heading}<br><span style="color:#22D3EE">${emphasis}</span></h1></td></tr>
<tr><td style="padding:20px 0 0;font:400 16px/26px ${font};color:#CBD5E1">${copy}</td></tr>
${code ? `<tr><td style="padding-top:26px"><table ${table} bgcolor="#0B1224" style="border:1px solid #31435D">
<tr><td style="padding:16px 16px 5px;font:600 11px/17px ${font};letter-spacing:1.6px;text-transform:uppercase;color:#94A3B8">${verification ? 'Verification code' : 'Invitation code'}</td></tr>
<tr><td class="key" style="padding:0 16px 16px;font:600 ${size}px/${size + 8}px Consolas,'Courier New',monospace;letter-spacing:${spacing}px;color:#F8FAFC;overflow-wrap:anywhere;user-select:all">${code}</td></tr>
</table></td></tr>` : ''}
${action}
<tr><td style="padding:20px 0 32px;font:400 14px/22px ${font};color:#CBD5E1">${hint}</td></tr>
<tr><td style="border-top:1px solid #2B3951;padding-top:22px;font:400 14px/22px ${font};color:#94A3B8">Need help? <a href="mailto:${help}" style="color:#F8FAFC;text-decoration:underline">Email William</a>. Keep your codes private.</td></tr>
</table></td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}

export function invitationHtml(code, reader = false, recovery = false) {
  return portalEmail({
    preview: 'Your private invitation is ready. Activate your account within 24 hours.',
    label: recovery ? 'Account recovery' : 'Project invitation',
    heading: recovery ? 'Recover your' : 'Welcome to your',
    emphasis: 'client portal.',
    copy: recovery ? 'Open your recovery link and request a verification code to confirm your email before replacing your sign-in details.' :
      (reader ? 'You can follow the updates I publish for your project.' :
      'Your project checklist is ready. We’ll use this space to share progress and review demos together.') +
      '<br><br>Choose a passkey or a password with an authenticator app. Once you’ve set it up, your project will open automatically.',
    url: activationUrl(code, recovery), button: recovery ? 'Recover your account' : 'Activate your portal',
    hint: 'Your invitation is valid for 24 hours. Please don’t forward it.<br><br>If the button doesn’t work, open ' +
      '<a href="' + home + '" style="color:#F8FAFC">manual setup</a> and enter this email address and invitation code:<br>' +
      '<span style="font:15px/24px monospace;overflow-wrap:anywhere;user-select:all;color:#F8FAFC">' + code + '</span>',
  });
}

export function verificationHtml(code, purpose) {
  if (typeof code !== 'string' || !/^[0-9]{8}$/.test(code)) {
    throw new Error('Invalid verification code');
  }

  return portalEmail({
    preview: 'Return to the portal to confirm your email within five minutes.',
    label: 'Account verification',
    heading: 'Confirm your',
    emphasis: purpose ? 'security change.' : 'email address.',
    copy: purpose ? 'Enter this code in your portal to ' + purpose + '. It expires in five minutes.' :
      'Enter this code in the portal tab you just opened. It expires in five minutes.',
    code, verification: true,
    hint: purpose ? 'If you didn’t request this change, contact William immediately. Never share this code.' :
      'If you didn’t start this request, ignore this email. I’ll never ask you to share the code.',
  });
}

export function reminderHtml(expires) {
  return portalEmail({
    preview: 'Open your original welcome email to activate your portal.',
    label: 'Project invitation',
    heading: 'Your invitation',
    emphasis: 'expires soon.',
    copy: 'Select <strong>Activate your portal</strong> in your original welcome email before ' +
      new Date(expires).toUTCString() + '.',
    button: 'Enter details manually',
    hint: 'If you need more time, reply to this email and I’ll arrange a new invitation.',
  });
}
