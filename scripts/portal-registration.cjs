// Pre User Registration on the dedicated passkey directory only.
exports.onExecutePreUserRegistration = async (event, api) => {
  const config = event.secrets;

  if (!config?.PORTAL_CONNECTION_REGISTER) {
    api.access.deny('unavailable', 'Registration is unavailable.');
    return;
  }

  if (event.connection?.name !== config.PORTAL_CONNECTION_REGISTER) {
    return;
  }

  try {
    if (config.PORTAL_CLIENT_ID && event.client?.client_id === config.PORTAL_CLIENT_ID &&
        config.PORTAL_REGISTRATION_SECRET?.length >= 40 && event.user?.email) {
      const result = await fetch('https://william-purnell-crm.vercel.app/api/portal-registration', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
        headers: { Authorization: 'Bearer ' + config.PORTAL_REGISTRATION_SECRET, 'Content-Type': 'text/plain' },
        body: event.user.email,
      });

      if (result.status === 204) {
        return;
      }
    }
  } catch {
    // Never expose the account, invitation or transport failure.
  }

  api.access.deny('invite_required', 'Start again from your portal invitation.');
};
