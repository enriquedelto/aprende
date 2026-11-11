import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript sources.
  transpilePackages: ["@aprende/db", "@aprende/core", "@aprende/ai", "@aprende/items", "@aprende/learning", "@aprende/ingest"],
  // Native / Node-only deps stay out of the bundle.
  serverExternalPackages: ["postgres", "pg-boss", "web-push", "@anthropic-ai/claude-agent-sdk", "@electric-sql/pglite", "@electric-sql/pglite-pgvector", "ts-fsrs", "@huggingface/transformers", "onnxruntime-node", "unpdf"],
  poweredByHeader: false,
  experimental: {
    // proxy.ts makes Next buffer every request body, and past this size the body arrives silently
    // cut (default 10 MB). Uploads go up to 100 MB (.apkg) and 25 MB (PDF).
    proxyClientMaxBodySize: "105mb",
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
