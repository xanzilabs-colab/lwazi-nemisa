import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { cpus: 1 },
  images: { unoptimized: true },
  trailingSlash: true,
  async redirects() {
    return [{ source: "/lwazi.html", destination: "/", permanent: false }];
  },
};

export default nextConfig;
