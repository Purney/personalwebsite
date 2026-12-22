// Auth0 Post Login, immediately BEFORE portal-auth0.cjs. Use only with the portal app.
exports.onExecutePostLogin = async (event, api) => {
  const secrets = event.secrets;

  if (!secrets?.PORTAL_CLIENT_ID || event.client?.client_id !== secrets.PORTAL_CLIENT_ID ||
      event.connection?.strategy === 'auth0') {
    return;
  }

  const connection = event.connection;
  const google = connection?.strategy === 'google-oauth2' && connection.name === secrets.PORTAL_CONNECTION_GOOGLE;
  const microsoft = connection?.strategy === 'waad' && connection.name === secrets.PORTAL_CONNECTION_MICROSOFT;

  if ((!google && !microsoft) || !connection.name || event.user?.email_verified !== true ||
      event.transaction?.protocol !== 'oidc-basic-profile' || !event.transaction.prompt?.includes('login') ||
      event.transaction.redirect_uri !== 'https://www.william-purnell.com/portal/auth/callback') {
    api.access.deny('Use an approved work account.');
    return;
  }

  const enrolled = event.user.enrolledFactors?.some((item) => item.type === 'otp');
  api.transaction.setMetadata('portalChallenge', Date.now());

  if (enrolled) {
    api.authentication.challengeWith({ type: 'otp' });
  } else {
    api.authentication.enrollWith({ type: 'otp' });
  }
};
