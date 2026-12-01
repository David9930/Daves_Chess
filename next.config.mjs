/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pg'],
  compress: false, // keeps SSE unbuffered; put gzip on the reverse proxy if wanted
};
export default nextConfig;
