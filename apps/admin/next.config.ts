import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

const projectDir = process.cwd();
loadEnvConfig(projectDir);

const nextConfig: NextConfig = {
  transpilePackages: ['@ecom/shared'],
  env: {
    API_URL: process.env.API_URL,
  },
};

export default nextConfig;
