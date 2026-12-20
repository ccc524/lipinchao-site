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
  integrations: [react(), mdx()],
  vite: {
    plugins: [tailwindcss()],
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
