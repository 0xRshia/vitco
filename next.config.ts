import type { NextConfig } from 'next';
import { adminAccountHref } from './src/lib/admin-links';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async redirects() {
    return ['/admin/users', '/dashboard/admin/users'].flatMap((source) => [
      { source, destination: adminAccountHref(), permanent: false },
      { source: source + '/:id', destination: adminAccountHref() + '/:id', permanent: false },
    ]);
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self)' },
        ],
      },
    ];
  },
};
export default config;
