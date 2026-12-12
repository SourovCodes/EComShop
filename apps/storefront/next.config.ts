import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image.
  output: 'standalone',
  // Monorepo: trace dependencies from the repo root so workspace packages are included.
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Where product and category images are: R2 in production, the API's
    // own /media folder in development.
    remotePatterns: [
      new URL('https://ecomshop-media.sourov.me/**'),
      new URL('http://localhost:4000/media/**'),
    ],
    // Only so development can resize images the local API serves.
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== 'production',
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
