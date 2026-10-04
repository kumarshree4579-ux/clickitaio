import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

const projectDir = process.cwd();
loadEnvConfig(projectDir);

const nextConfig: NextConfig = {
  env: {
    API_URL: process.env.API_URL,
  },
};

export default nextConfig;
