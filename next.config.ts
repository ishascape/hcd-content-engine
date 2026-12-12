import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native modules used only on the server for rendering and image processing.
  serverExternalPackages: ["sharp", "@resvg/resvg-js"],
  outputFileTracingIncludes: {
    "/api/**/*": ["./public/fonts/**/*", "./seed/**/*"],
  },
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
  },
};

export default nextConfig;
