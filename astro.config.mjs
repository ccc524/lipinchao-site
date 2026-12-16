// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://example.com', // TODO: 部署后替换为正式域名
  integrations: [react(), mdx()],
  vite: {
    plugins: [tailwindcss()],
  },
});
