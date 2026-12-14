import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['postgres'],
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  images: { unoptimized: true },
};
export default config;
