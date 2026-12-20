import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { withBase } from '../lib/base';

export const GET: APIRoute = async ({ site }) => {
  const origin = (site || new URL('https://soulmaker.cc')).origin;
  const projects = await getCollection('projects', ({ data }) => !data.draft);
  const notes = await getCollection('notes', ({ data }) => !data.draft);

  const paths = [
    withBase('/'),
    withBase('/projects'),
    withBase('/about'),
    withBase('/notes'),
    ...projects.map((p) => withBase(`/projects/${p.id}`)),
    ...notes.map((n) => withBase(`/notes/${n.id}`)),
  ];

  const today = new Date().toISOString().slice(0, 10);
  const urlsXml = paths
    .map(
      (p) =>
        `  <url>\n    <loc>${new URL(p, origin).href}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`,
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
