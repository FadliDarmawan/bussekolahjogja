/** @type {import('next').NextConfig} */
export default {
  experimental: { serverComponentsExternalPackages: ["@electric-sql/pglite"] },
  async rewrites() {
    return [{ source: "/", destination: "/index.html" }];
  },
};
