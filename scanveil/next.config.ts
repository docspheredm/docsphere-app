import type { NextConfig } from "next";

// Fully static, client-only app: images are processed in the browser and never
// uploaded. Deploy the `out/` folder to any static host (see public/_headers, vercel.json).
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
