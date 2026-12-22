import { Configuration } from 'openid-client';
import { createAuth } from './auth.js';
import { loginConnections } from './client-login.js';

// Call once per private deployment with an isolated auth database.
// Never derive the relying party, issuer or endpoints from a browser request.
export function deploymentAuth(app, db, env = process.env, probe, pilotPin, accounts) {
  if (app !== 'crm' && app !== 'portal') {
    throw new Error('Unknown private application');
  }

  const prefix = app.toUpperCase() + '_OIDC_';

  function required(key) {
    const value = env[prefix + key];

    if (typeof value !== 'string' || !value.trim()) {
      throw new Error('Missing ' + prefix + key);
    }

    return value;
  }

  const config = new Configuration({
    issuer: required('ISSUER'),
    authorization_endpoint: required('AUTHORIZATION_ENDPOINT'),
    token_endpoint: required('TOKEN_ENDPOINT'),
    jwks_uri: required('JWKS_URI'),
  }, required('CLIENT_ID'), required('CLIENT_SECRET'));

  return createAuth({
    app,
    db,
    config,
    probe,
    pilotPin,
    accounts,
    connections: accounts ? loginConnections(env) : undefined,
    redeem: accounts?.redeem,
    cedarPin: pilotPin === undefined ? undefined : env.PORTAL_CEDAR_PIN,
    origin: required('ORIGIN'),
    ownerSubject: app === 'crm' ? required('OWNER_SUBJECT') : undefined,
    ownerAcr: app === 'crm' ? required('OWNER_ACR') : undefined,
    portalAcr: app === 'portal' ? required('PASSKEY_ACR') : undefined,
  });
}
