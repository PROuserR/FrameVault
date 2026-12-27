import type { NextConfig } from 'next';
import { buildAllowedDevOrigins } from './src/utils/core/devOriginConfig';

const nextConfig: NextConfig = {
  allowedDevOrigins: buildAllowedDevOrigins(),
  images: {
    unoptimized: true,
  },
  compress: true,
  poweredByHeader: false,
  httpAgentOptions: {
    keepAlive: true,
  },
  experimental: {
    optimizePackageImports: [
      'lucide-react',
      'motion',
      '@tanstack/react-query',
      '@tanstack/react-table',
      '@tanstack/react-virtual',
    ],
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },
  serverExternalPackages: ['sharp', 'playwright-core', 'got-scraping'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
};

export default nextConfig;


