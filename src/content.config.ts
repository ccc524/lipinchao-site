import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    period: z.string(),
    role: z.string(),
    category: z.enum(['具身智能', '实时平台', '方案架构', '视觉算法', '大模型应用']),
    tags: z.array(z.string()),
    order: z.number(),
    featured: z.boolean().default(false),
    cover: z.string().optional(),
    demo: z
      .object({
        key: z.enum(['g1-mujoco', 'fire-platform', 'multi-robot-adapter']).optional(),
        name: z.string(),
        desc: z.string(),
        stage: z.string(),
      })
      .optional(),
    metrics: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
    draft: z.boolean().default(false),
  }),
});

const notes = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/notes' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    date: z.string(),
    tags: z.array(z.string()),
    draft: z.boolean().default(false),
  }),
});

export const collections = { projects, notes };
