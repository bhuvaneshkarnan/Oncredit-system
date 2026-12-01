import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ['*.ngrok-free.dev', '*.ngrok.io', '*.trycloudflare.com'],
  serverExternalPackages: ['pdfkit'],
  outputFileTracingIncludes: {
    '/api/customers/*/statement': ['./src/assets/fonts/**/*'],
    '/api/customers/*/statement/send': ['./src/assets/fonts/**/*'],
  },
};

export default nextConfig;
