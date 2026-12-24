/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  logging: { incomingRequests: false },
  async rewrites() {
    const host = [{ type: 'host', value: 'www\\.william-purnell\\.com' }];
    const crm = 'https://william-purnell-crm.vercel.app';

    return [
      { source: '/crm', has: host, destination: crm + '/' },
      ...['/portal', '/portal/device', '/portal/auth/start'].map((path) => ({
        source: path,
        has: host,
        destination: crm + path,
      })),
      ...['start', 'callback', 'logout'].map((action) => ({
        source: '/crm/auth/' + action,
        has: host,
        destination: crm + '/auth/' + action,
      })),
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    localPatterns: [
      {
        pathname: '/resources/*.png',
        search: '',
      },
      {
        pathname: "/assets/images/**",
        search: "",
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/((?!crm(?:/|$)|portal(?:/|$)).*)',
        headers: [{
          key: 'Content-Security-Policy',
          value: "base-uri 'none'; object-src 'none'; frame-ancestors 'self'",
        }],
      },
      {
        source: '/fonts/inter-latin.woff2',
        headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }],
      },
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), usb=(), display-capture=(), publickey-credentials-get=(self), publickey-credentials-create=(self)",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
