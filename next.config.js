const { withSentryConfig } = require('@sentry/nextjs/config');

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.youtube.com",
      },
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
    ],
  },
  outputFileTracingIncludes: {
    '/*': ['./migrations/**/*'],
  },
  // UX-05: the five destinations replace these pages. Temporary (307) so the paths stay free
  // to reuse. /dashboard's panels now live on Coach → Insights (/ai-insights); /ai-features
  // described the same plan that /pricing sells.
  async redirects() {
    return [
      { source: '/dashboard', destination: '/today', permanent: false },
      { source: '/ai-features', destination: '/pricing', permanent: false },
    ];
  },
};

module.exports = withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  // Upload readable stack traces only where a token is set (CI or Vercel).
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  webpack: { autoInstrumentMiddleware: false },
});
