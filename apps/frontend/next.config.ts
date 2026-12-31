import type { NextConfig } from 'next';

// Where the Express API runs. Read on the Next.js server only (no NEXT_PUBLIC_ prefix),
// so the browser never needs to know it.
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // These three came with the scaffold. Keep them.
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },

  // Our shared zod schemas live in packages/schema-types as TypeScript source (no build step).
  // This tells Next.js to compile that package together with the app's own files.
  transpilePackages: ['@repo/schema-types'],

  // The tests run a second Next.js server next to your dev server. A separate build folder
  // (NEXT_DIST_DIR=.next-test) stops the two from overwriting each other's files.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',

  // The browser only ever talks to http://localhost:3000. Any request to /api/... is
  // forwarded by Next.js to Express. Same origin = cookies just work, without the browser needing CORS.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${BACKEND_URL}/api/:path*` }];
  },
};

export default nextConfig;
