const { withSentryConfig } = require('@sentry/nextjs');

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    instrumentationHook: true, // runs src/instrumentation.ts; not needed from Next 15
  },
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
  webpack: (config, { isServer }) => {
    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      {
        module: /@prisma[\\/]instrumentation/,
        message: /Critical dependency/,
      },
    ];
    return config;
  },
};

module.exports = withSentryConfig(nextConfig, {
  silent: true,
  telemetry: false,
  // Upload readable stack traces only where a token is set (CI or Vercel).
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  webpack: { autoInstrumentMiddleware: false },
});
