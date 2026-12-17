// Auth0 Post Login Action for a dedicated pilot tenant. No external calls.
const { createHash } = require('node:crypto');

// The deployed pilot can temporarily supply a one-way identity pin and an absolute expiry.
exports.onExecutePostLogin = async (event, api) => {
  return checkLogin(event, api, '', 0);
};

async function checkLogin(event, api, setupPin, setupUntil) {
  const client = event.secrets?.PORTAL_CLIENT_ID;

  if (!client || event.client?.client_id !== client) {
    return;
  }

  const methods = event.authentication?.methods;
  const method = Array.isArray(methods) && methods.length === 1 ? methods[0] : null;
  const at = typeof method?.timestamp === 'string' ? Date.parse(method.timestamp) : NaN;
  const age = Date.now() - at;
  const prompts = event.transaction?.prompt;

  if (event.user?.email_verified !== true || !event.user.email?.trim() ||
      event.transaction?.protocol !== 'oidc-basic-profile' || !Array.isArray(prompts) ||
      !prompts.includes('login') ||
      !Number.isFinite(age) || age < -30000 || age > 300000) {
    api.access.deny('Sign in again with your verified work email and passkey.');
    return;
  }

  if (method.name === 'passkey') {
    api.idToken.setCustomClaim('https://www.william-purnell.com/portal/authentication', 'auth0-passkey-v1');
    return;
  }

  const scopes = event.transaction.requested_scopes;

  if (method.name === 'pwd' && Date.now() < setupUntil && event.connection?.name === 'william-portal-clients' &&
      event.transaction.redirect_uri === 'https://www.william-purnell.com/crm/auth/passkey' &&
      Array.isArray(scopes) && scopes.length === 2 && scopes.includes('openid') && scopes.includes('email')) {
    const identity = ['https://dev-vuyze785gwn4gtrj.eu.auth0.com/', event.user.user_id, event.user.email];

    if (createHash('sha256').update(identity.join('\n')).digest('hex') === setupPin) {
      // Never assert passkey evidence or grant a session on this path.
      api.idToken.setCustomClaim('https://www.william-purnell.com/portal/setup', 'password-only');
      return;
    }
  }

  api.access.deny('Sign in again with your verified work email and passkey.');
}

exports.checkLogin = checkLogin;
