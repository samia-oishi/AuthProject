import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Compile the shared TypeScript package from packages/schema-types.
  transpilePackages: ["@repo/schema-types"],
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
