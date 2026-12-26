import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

// docs.yml sets it to /<repository>. The site has no base path in dev mode.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  output: "export",
  basePath,
  images: {
    unoptimized: true,
  },
  transpilePackages: ["@onrails/result", "@onrails/maybe", "@onrails/pattern"],
  // typescript does dynamic fs/module access that the bundler can't statically
  // resolve; keep it external so it runs as plain Node at prerender (used by
  // fumadocs-twoslash in components/twoslash-snippet.tsx).
  serverExternalPackages: ["typescript"],
};

export default withMDX(config);
