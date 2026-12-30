import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: () => [{ source: "/(.*)", headers: securityHeaders() }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/** For every page and API answer. `next build` writes them into the build. */
function securityHeaders() {
  const isDev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    // Next.js writes small scripts into the page. Refusing them would mean
    // building the page anew for every visit, so they stay allowed.
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  const headers = [
    { key: "Content-Security-Policy", value: policy.join("; ") },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=()" },
  ];
  // Browsers ignore this one on plain HTTP, such as `npm start` on a laptop.
  if (!isDev) headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
  return headers;
}

export default nextConfig;
