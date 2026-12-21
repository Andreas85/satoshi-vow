import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@satoshi-vow/core"],
  serverExternalPackages: [],
};

export default nextConfig;
