/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
  eslint: {
    // Lint continua rodando em CI/dev normalmente; isso só evita travar o build
    // em ambientes onde plugins de lint ainda não foram instalados.
    ignoreDuringBuilds: false,
  },
};

module.exports = nextConfig;
