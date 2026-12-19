import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@habitproof/core"],
  serverExternalPackages: [],
};

export default nextConfig;
