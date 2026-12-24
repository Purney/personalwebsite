import { escape } from './guidance.js';

export function verifyOwner(target, purpose) {
  return `<section id="payee"><h2>Verify your identity</h2>
    <p>Use your owner passkey to ${escape(purpose)}. Verification lasts five minutes.</p>
    <form method="post" action="/crm?security=confirm&amp;next=${encodeURIComponent(target)}">
    <button>Verify with owner passkey</button></form></section>`;
}
