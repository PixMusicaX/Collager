/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Phantom Reel was renamed Royal.
  async redirects() {
    return [{ source: "/phantom", destination: "/royal", permanent: true }];
  },
};
export default nextConfig;
