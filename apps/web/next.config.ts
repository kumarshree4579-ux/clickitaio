import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

const projectDir = process.cwd();
loadEnvConfig(projectDir);
const configuredApiUrl = process.env.API_URL?.trim();
if (!configuredApiUrl) {
  throw new Error('API_URL must be set in apps/web/.env or the deployment environment');
}
const apiUrl = configuredApiUrl.replace(/\/+$/, '');

const nextConfig: NextConfig = {
  transpilePackages: ['@ecom/shared'],
  env: {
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
        destination: `${apiUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
