import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Compile the shared TypeScript package from packages/contracts.
  transpilePackages: ["@repo/contracts"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
