import type { NextConfig } from "next";
import { appRoutes } from "./src/config/routes";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: appRoutes.appHome,
        destination: appRoutes.collectors,
        permanent: false,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "assets.stockbit.com",
      },
    ],
  },
};

export default nextConfig;
