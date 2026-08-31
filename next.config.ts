import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root so Next does not pick up an unrelated
  // package-lock.json in a parent directory.
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
