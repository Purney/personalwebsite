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

  if (methods.length !== 1) {
    api.access.deny('Multiple authentication methods were reported.');
    return;
  }

  const method = methods[0];

  if (method?.name !== 'passkey') {
    api.access.deny('The authentication method was not a passkey.');
    return;
  }

  const at = typeof method.timestamp === 'string' ? Date.parse(method.timestamp) : NaN;
  const age = Date.now() - at;

  if (!Number.isFinite(age)) {
    api.access.deny('The passkey timestamp was missing or invalid.');
    return;
  }

  if (age < -30000 || age > 300000) {
    api.access.deny('The passkey timestamp was outside the allowed window.');
    return;
  }

  api.idToken.setCustomClaim('https://www.william-purnell.com/portal/authentication', 'auth0-passkey-v1');
};
