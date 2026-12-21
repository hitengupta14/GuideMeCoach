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
};

module.exports = withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  // Upload readable stack traces only where a token is set (CI or Vercel).
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  webpack: { autoInstrumentMiddleware: false },
});
