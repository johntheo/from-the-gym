import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Coming back to a dynamic page (the home) reuses what the client already has instead of showing the loading
  // screen again; <Revalidate> on the page fetches the fresh version in the background.
  experimental: { staleTimes: { dynamic: 300 } },
};

export default nextConfig;
