/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ] }],
  // @krikbuzz/shared ships untranspiled ES module source
  transpilePackages: ['@krikbuzz/shared'],
};
export default nextConfig;
