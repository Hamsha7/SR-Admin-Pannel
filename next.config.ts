import type { NextConfig } from 'next';

const config: NextConfig = {
  // lets a production build run beside a running `next dev` (NEXT_DIST_DIR=.next-build npm run build)
  distDir: process.env.NEXT_DIST_DIR || '.next',
  serverExternalPackages: ['postgres'],
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  images: { unoptimized: true },
};
export default config;
