import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.youtube.com",
        pathname: "/vi/**",
      },
      // Library covers, from our own storage bucket
      ...(supabaseUrl
        ? [new URL("/storage/v1/object/public/library/**", supabaseUrl)]
        : []),
    ],
  },
  async redirects() {
    return [
      {
        source: "/bio",
        destination: "/link",
        permanent: true,
      },
      {
        source: "/talk-it-over",
        destination: "/burp-it",
        permanent: true,
      },
      {
        source: "/talk-it-over/:path*",
        destination: "/burp-it/:path*",
        permanent: true,
      },
      {
        source: "/talkitover",
        destination: "/burp-it",
        permanent: true,
      },
      {
        source: "/talkitover/:path*",
        destination: "/burp-it/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
