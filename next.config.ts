import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ['127.0.0.1'],
  cacheComponents: true,
  partialPrefetching: true,
  // Avoid loader child-process socket startup failures on the office Windows laptop.
  experimental: { turbopackPluginRuntimeStrategy: 'workerThreads' },
  async headers() {
    return [{ source: '/sw.js', headers: [
      { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
      { key: 'Service-Worker-Allowed', value: '/' },
      { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
    ] }];
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        source: '/delivery-challans',
        destination: '/company/delivery-challans',
        permanent: true,
      },
      {
        source: '/delivery-channels',
        destination: '/company/delivery-challans',
        permanent: true,
      },
      {
        source: '/company/delivery-channels',
        destination: '/company/delivery-challans',
        permanent: true,
      },
      {
        source: '/sales',
        destination: '/company/sales',
        permanent: true,
      },
      {
        source: '/purchases',
        destination: '/company/purchases',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
