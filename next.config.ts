import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Picture uploads go through a server action. The default limit is 1 MB.
    serverActions: { bodySizeLimit: "5mb" },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.shopify.com",
      },
    ],
  },
};

export default nextConfig;