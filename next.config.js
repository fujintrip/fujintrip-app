/** @type {import('next').NextConfig} */
const nextConfig = {
  // One PDF route. The address older pages used leads to it.
  async redirects() {
    return [{ source: '/api/trips/:id/pdf', destination: '/api/trips/:id/download', permanent: false }];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'upload.wikimedia.org' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
};
module.exports = nextConfig;
