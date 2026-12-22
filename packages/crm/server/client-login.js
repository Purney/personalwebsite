const claim = 'https://www.william-purnell.com/portal/authentication';

export function loginConnections(env) {
  const connections = {};

  for (const method of ['google', 'microsoft', 'register']) {
    const name = env['PORTAL_CONNECTION_' + method.toUpperCase()];

    if (name && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(name)) {
      connections[method] = name;
    }
  }

  if (new Set(Object.values(connections)).size !== Object.keys(connections).length) {
    throw new Error('Portal connections must be distinct');
  }

  return Object.freeze(connections);
}

export function workProof(claims, attempt, connections, now) {
  const method = attempt.method;
  const proof = claims?.[claim];
  const started = attempt.startedAt?.getTime();

  return Boolean(['google', 'microsoft'].includes(method) && connections?.[method] &&
    proof?.policy === 'work-mfa-v1' && proof.connection === connections[method] &&
    proof.method === method && proof.factor === 'otp' &&
    Number.isSafeInteger(started) && Number.isSafeInteger(proof.login) &&
    Number.isSafeInteger(proof.mfa) && proof.login >= Math.max(started, now - 300000) &&
    proof.mfa >= proof.login && proof.mfa <= now + 30000 &&
    Number.isSafeInteger(claims.auth_time) && claims.auth_time * 1000 >= started - 1000 &&
    claims.auth_time * 1000 <= proof.mfa + 30000);
}
