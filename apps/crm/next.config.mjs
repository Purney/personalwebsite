import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

const config = {
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
  logging: { incomingRequests: false },
};

export default config;
