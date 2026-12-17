// Auth0 Post Login Action for a dedicated pilot tenant. No external calls.
exports.onExecutePostLogin = async (event, api) => {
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
      !prompts.includes('login') || method?.name !== 'passkey' ||
      !Number.isFinite(age) || age < -30000 || age > 300000) {
    api.access.deny('Sign in again with your verified work email and passkey.');
    return;
  }

  api.idToken.setCustomClaim('https://www.william-purnell.com/portal/authentication', 'auth0-passkey-v1');
};
