import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: false,
  turbopack: {
    root: __dirname,
  },
  async rewrites() {
    const backendUrl = process.env.NODE_ENV === 'production'
      ? process.env.VECTORHIRE_SCOPED_BACKEND_URL
      : process.env.BACKEND_URL || 'http://localhost:4000';
    if (!backendUrl) return [];
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
