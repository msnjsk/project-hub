import path from "node:path";

import type { NextConfig } from "next";

// In development the browser talks only to Next.js, which forwards /api/* to
// the NestJS API, so the session cookie stays same-origin. In Docker, nginx
// routes /api/* to the API directly and this rewrite is not reached.
const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  output: "standalone",
  // Trace from the monorepo root so the standalone server lands at apps/web/server.js.
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
