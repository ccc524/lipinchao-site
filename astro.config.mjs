// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';

const rawBase = (process.env.SITE_BASE || '/').trim();
const normalizedBase =
  rawBase === '/' || rawBase === '' ? '/' : `/${rawBase.replace(/^\/+|\/+$/g, '')}`;
const siteOrigin = (process.env.SITE_ORIGIN || 'https://soulmaker.cc').trim().replace(/\/+$/, '');

export default defineConfig({
  site: siteOrigin,
  base: normalizedBase,
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  integrations: [react(), mdx()],
  vite: {
    plugins: [tailwindcss()],
    build: {
      chunkSizeWarningLimit: 600,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'three-vendor',
                test: /node_modules[\\/]three/,
              },
              {
                name: 'react-vendor',
                test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              },
            ],
          },
        },
      },
    },
    server: {
      proxy: {
        [`${normalizedBase === '/' ? '' : normalizedBase}/api`]: {
          target: 'http://127.0.0.1:8787',
          changeOrigin: true,
          rewrite: (p) =>
            normalizedBase === '/' ? p : p.replace(new RegExp(`^${normalizedBase}`), ''),
        },
      },
    },
  },
});
