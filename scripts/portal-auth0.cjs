// Auth0 Post Login Action for a dedicated pilot tenant. No external calls.
exports.onExecutePostLogin = async (event, api) => {
  const client = event.secrets?.PORTAL_CLIENT_ID;

  if (!client || event.client?.client_id !== client) {
    return;
  }

  const methods = event.authentication?.methods;
  const prompts = event.transaction?.prompt;

  if (event.user?.email_verified !== true || !event.user.email?.trim()) {
    api.access.deny('A verified email is required.');
    return;
  }

  if (event.transaction?.protocol !== 'oidc-basic-profile') {
    api.access.deny('An interactive authorisation code is required.');
    return;
  }

  if (!Array.isArray(prompts) || !prompts.includes('login')) {
    api.access.deny('The login prompt was missing.');
    return;
  }

  if (!Array.isArray(methods) || !methods.length) {
    api.access.deny('Authentication method evidence was missing.');
    return;
  }

  const timestamps = methods.map((entry) =>
    typeof entry?.timestamp === 'string' ? Date.parse(entry.timestamp) : NaN
  );

  if (!timestamps.every(Number.isFinite)) {
    api.access.deny('The passkey timestamp was missing or invalid.');
    return;
  }

  const at = Math.max(...timestamps);
  const latest = methods.filter((entry, index) => timestamps[index] === at);

  if (methods.some((entry) => !['passkey', 'pwd', 'mfa'].includes(entry.name)) ||
      latest.some((entry) => entry.name !== 'passkey')) {
    api.access.deny('A fresh passkey is required as the final sign-in method.');
    return;
  }

  const age = Date.now() - at;

  if (age < -30000 || age > 300000) {
    api.access.deny('The passkey timestamp was outside the allowed window.');
    return;
  }

  const claim = 'https://www.william-purnell.com/portal/authentication';

  if (methods.length > 1) {
    api.idToken.setCustomClaim(claim, 'auth0-passkey-timed-v2');
    api.idToken.setCustomClaim(claim + '/at', at);
    return;
  }

  api.idToken.setCustomClaim(claim, 'auth0-passkey-v1');
};
