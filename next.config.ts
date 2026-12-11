import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["pdf-lib", "pdf-to-img", "pdfjs-dist"],
  devIndicators: false,
  turbopack: {
    root: process.cwd()
  }
};

export default nextConfig;
