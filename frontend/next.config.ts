import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // A build of its own for a test server (NEXT_DIST_DIR), so the running servers' build is not replaced under them.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // OCR of uploaded dashboard designs (designReader.ts) runs Tesseract in a worker thread from its own files.
  serverExternalPackages: ["tesseract.js", "tesseract.js-core"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
