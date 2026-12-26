import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Tunnel hosts must be trusted before Next.js serves their scripts and HMR connection.
  allowedDevOrigins: [
    '127.0.0.1',
    ...(process.env.DEV_ALLOWED_ORIGINS || '').split(',').map(host => host.trim()).filter(Boolean),
  ],
  poweredByHeader: false,
  output: "standalone",
  // Browser tests depend on backend packages and are checked by npm run typecheck.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async rewrites() {
    const backend = (process.env.API_BASE_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ] }];
  },
};
export default nextConfig;
