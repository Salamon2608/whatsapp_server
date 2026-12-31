import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp", "bcryptjs"],
  experimental: {
    optimizePackageImports: ["@xyflow/react", "lucide-react", "date-fns"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
