import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.githubusercontent.com',
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: '/socket.io/:path*',
        destination: `${process.env.API_URL || 'http://localhost:4000'}/socket.io/:path*`
      }
    ];
  },
  async redirects() {
    return [
      {
        source: '/workspaces/:workspaceId/projects',
        destination: '/workspaces/:workspaceId?tab=projects',
        permanent: false,
      },
      {
        source: '/workspaces/:workspaceId/projects/breakdown',
        destination: '/workspaces/:workspaceId/prd',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
