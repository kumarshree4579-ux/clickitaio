import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

const projectDir = process.cwd();
loadEnvConfig(projectDir);

const nextConfig: NextConfig = {
  transpilePackages: ['@ecom/shared'],
  env: {
    API_URL: process.env.API_URL,
    SITE_URL: process.env.SITE_URL,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'plus.unsplash.com' },
    ],
  },
  experimental: {
    staleTimes: {
      dynamic: 60, // Cache dynamic routes (like /products with search params) for 60 seconds
      static: 180, // Cache static routes for 3 minutes
    },
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.API_URL || 'http://127.0.0.1:4000'}/:path*`,
      },
    ];
  },
};

export default nextConfig;
