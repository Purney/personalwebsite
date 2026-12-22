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
  const connection = event.connection;

  if (connection && connection.strategy !== 'auth0') {
    const google = connection.strategy === 'google-oauth2' && connection.name === event.secrets.PORTAL_CONNECTION_GOOGLE;
    const microsoft = connection.strategy === 'waad' && connection.name === event.secrets.PORTAL_CONNECTION_MICROSOFT;
    const login = event.transaction.metadata?.portalChallenge;

    if ((!google && !microsoft) || !connection.name || !Number.isSafeInteger(login) ||
        event.transaction.redirect_uri !== 'https://www.william-purnell.com/portal/auth/callback' ||
        login < Date.now() - 300000 || at < login || at > Date.now() + 30000 ||
        latest.length !== 1 || latest[0].name !== 'mfa' || latest[0].type !== 'otp' ||
        methods.some((entry) => ['recovery', 'pwd'].includes(entry.name))) {
      api.access.deny('Fresh work account MFA is required.');
      return;
    }

    api.idToken.setCustomClaim('https://www.william-purnell.com/portal/authentication', {
      policy: 'work-mfa-v1', method: google ? 'google' : 'microsoft',
      connection: connection.name, factor: 'otp', login, mfa: at,
    });
    return;
  }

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
