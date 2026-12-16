import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

const projectDir = process.cwd();
loadEnvConfig(projectDir);
const configuredApiUrl = process.env.API_URL?.trim();
if (!configuredApiUrl) {
  throw new Error('API_URL must be set in apps/admin/.env or the deployment environment');
}

const nextConfig: NextConfig = {
  transpilePackages: ['@ecom/shared'],
};

export default nextConfig;
