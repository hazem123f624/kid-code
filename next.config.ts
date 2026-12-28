import type { NextConfig } from "next";

const securityHeaders = [
  // Games run in srcdoc iframes. frame-src on the parent stops a game from
  // navigating its frame to another website. Only add directives that are safe
  // for srcdoc children too, because they inherit this policy.
  {
    key: "Content-Security-Policy",
    value: "frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
