import type { NextConfig } from "next";

// Production: a static export (frontend/out) served by the FastAPI backend on the same port.
// Development (`npm run dev`): proxy /api to the backend on :8000.
const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...(isDev
    ? { rewrites: async () => [{ source: "/api/:path*", destination: "http://127.0.0.1:8000/api/:path*" }] }
    : { output: "export" as const }),
};

export default nextConfig;
