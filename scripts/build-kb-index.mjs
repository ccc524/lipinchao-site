import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const API_KEY = process.env.DASHSCOPE_API_KEY || '';
const BASE_URL = (process.env.DASHSCOPE_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/$/, '');
const WORKSPACE = process.env.DASHSCOPE_WORKSPACE || '';
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-v3';
const EMBEDDING_DIMS = Number(process.env.EMBEDDING_DIMS || 512);
const OUT_FILE = path.join(ROOT, 'data', 'kb-index.json');
const LOCAL_CFG_PATH = path.join(ROOT, '.kb-local.json');

// 从本地外置忽略配置 (.kb-local.json) 按需读取私有语料路径与脱敏词表，保证公开仓库自身不含任何敏感字面量
const localCfg = fs.existsSync(LOCAL_CFG_PATH)
  ? JSON.parse(fs.readFileSync(LOCAL_CFG_PATH, 'utf8'))
  : { sanitizeRules: [], forbiddenPatterns: [], kbWhitelist: [] };

const SANITIZE_RULES = [
  ...(localCfg.sanitizeRules || []).map(([pat, rep]) => [new RegExp(pat, 'g'), rep]),
  [/sk-[a-zA-Z0-9._-]{16,}/g, '[REDACTED_KEY]'],
];

const FORBIDDEN_PATTERNS = [
  ...(localCfg.forbiddenPatterns || []).map((pat) => new RegExp(pat)),
  /sk-ws-|sk-[a-zA-Z0-9]{20,}/,
];

function sanitizeText(text) {
  let out = text;
  for (const [re, rep] of SANITIZE_RULES) {
    out = out.replace(re, rep);
  }
  return out;
}

/**
 * 轻量中英混合分词器（用于 Orama BM25）：
 * - 英文/数字/技术标识符保留完整词元（如 rh56dftp-2l, aes-256-gcm, fast-lio2, ros2, /cmd_vel）
 * - 中文按 2-gram + 单字展开，免依赖重型词典即可实现高召回
 */
export function tokenizeForSearch(text) {
  const lower = String(text || '').toLowerCase();
  const tokens = [];

  const asciiMatches = lower.match(/[a-z0-9][a-z0-9._/-]{1,32}/g) || [];
  for (const m of asciiMatches) {
    tokens.push(m);
    if (m.includes('-') || m.includes('_') || m.includes('/')) {
      for (const part of m.split(/[-_/]+/)) {
        if (part.length >= 2) tokens.push(part);
      }
    }
  }

  const cjkRuns = lower.match(/[\u4e00-\u9fff]+/g) || [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      tokens.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        tokens.push(run.slice(i, i + 2));
      }
      if (run.length <= 12) {
        for (const ch of run) tokens.push(ch);
      }
    }
  }

  return tokens.join(' ');
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: raw };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_]+)\s*:\s*(.+)$/);
    if (kv) {
      meta[kv[1]] = kv[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return { meta, body: raw.slice(match[0].length) };
}

function cleanMdxBody(body) {
  return body
    .replace(/^import\s+.*?;\s*$/gm, '')
    .replace(/<[A-Z][A-Za-z0-9]*\b[^>]*\/>/g, '')
    .replace(/<[A-Z][A-Za-z0-9]*\b[^>]*>[\s\S]*?<\/[A-Z][A-Za-z0-9]*>/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

/**
 * 按 Markdown 标题层级切分，保护代码块/表格不被截断，每个切片附带树状面包屑路径（breadcrumb）
 */
function chunkMarkdown({ raw, docTitle, category, url, sourceName, maxChars = 850 }) {
  const { meta, body } = parseFrontmatter(raw);
  const title = meta.title || docTitle;
  const cleaned = sanitizeText(cleanMdxBody(body));
  const lines = cleaned.split('\n');

  const headingStack = [];
  const sections = [];
  let currentLines = [];
  let inCodeFence = false;

  const flushSection = () => {
    const text = currentLines.join('\n').trim();
    if (text.length >= 25) {
      const pathParts = [category, title, ...headingStack.map((h) => h.text)];
      sections.push({
        headingPath: pathParts.join(' > '),
        sectionTitle: headingStack.length ? headingStack[headingStack.length - 1].text : title,
        text,
      });
    }
    currentLines = [];
  };

  for (const line of lines) {
    if (/^```/.test(line.trim())) {
      inCodeFence = !inCodeFence;
      currentLines.push(line);
      continue;
    }
    if (!inCodeFence) {
      const hMatch = line.match(/^(#{1,4})\s+(.+?)\s*$/);
      if (hMatch) {
        flushSection();
        const level = hMatch[1].length;
        const text = hMatch[2].replace(/[*`#]/g, '').trim();
        while (headingStack.length && headingStack[headingStack.length - 1].level >= level) {
          headingStack.pop();
        }
        headingStack.push({ level, text });
        continue;
      }
    }
    currentLines.push(line);
  }
  flushSection();

  const chunks = [];
  for (const sec of sections) {
    if (sec.text.length <= maxChars) {
      chunks.push(sec);
    } else {
      const blocks = sec.text.split(/\n{2,}/);
      let buf = '';
      let partIdx = 1;
      for (const blk of blocks) {
        if (buf && (buf.length + blk.length + 2) > maxChars) {
          chunks.push({
            headingPath: `${sec.headingPath} (${partIdx})`,
            sectionTitle: sec.sectionTitle,
            text: buf.trim(),
          });
          partIdx += 1;
          buf = blk;
        } else {
          buf = buf ? `${buf}\n\n${blk}` : blk;
        }
      }
      if (buf.trim().length >= 25) {
        chunks.push({
          headingPath: partIdx > 1 ? `${sec.headingPath} (${partIdx})` : sec.headingPath,
          sectionTitle: sec.sectionTitle,
          text: buf.trim(),
        });
      }
    }
  }

  return {
    docTitle: title,
    category,
    url,
    sourceName,
    headings: sections.map((s) => s.sectionTitle).filter((v, i, a) => a.indexOf(v) === i).slice(0, 12),
    chunks: chunks.map((c, idx) => ({
      id: `${sourceName}#${idx}`,
      docTitle: title,
      category,
      url,
      breadcrumb: c.headingPath,
      sectionTitle: c.sectionTitle,
      content: c.text,
      contextualText: `【${c.headingPath}】\n${c.text}`,
    })),
  };
}

function collectSources() {
  const docs = [];

  // 1. 站内项目详页 (src/content/projects)
  const projDir = path.join(ROOT, 'src', 'content', 'projects');
  for (const file of fs.readdirSync(projDir).filter((f) => /\.(md|mdx)$/.test(f))) {
    const slug = file.replace(/\.(md|mdx)$/, '');
    const raw = fs.readFileSync(path.join(projDir, file), 'utf8');
    docs.push(chunkMarkdown({
      raw,
      docTitle: slug,
      category: '项目经历',
      url: `/projects/${slug}`,
      sourceName: `project-${slug}`,
    }));
  }

  // 2. 站内工程笔记 (src/content/notes)
  const noteDir = path.join(ROOT, 'src', 'content', 'notes');
  for (const file of fs.readdirSync(noteDir).filter((f) => /\.(md|mdx)$/.test(f))) {
    const slug = file.replace(/\.(md|mdx)$/, '');
    const raw = fs.readFileSync(path.join(noteDir, file), 'utf8');
    docs.push(chunkMarkdown({
      raw,
      docTitle: slug,
      category: '工程笔记',
      url: `/notes/${slug}`,
      sourceName: `note-${slug}`,
    }));
  }

  // 3. 个人履历与核心能力 (src/data/profile.ts)
  const profilePath = path.join(ROOT, 'src', 'data', 'profile.ts');
  if (fs.existsSync(profilePath)) {
    const rawTs = fs.readFileSync(profilePath, 'utf8');
    const readable = rawTs
      .replace(/export\s+(?:interface|type)[\s\S]*?^\}/gm, '')
      .replace(/export\s+const\s+profile[^=]*=\s*/, '# 个人简介与核心竞争力\n\n')
      .replace(/['"`]/g, '')
      .replace(/[{}\[\]]/g, '')
      .replace(/,\s*$/gm, '');
    docs.push(chunkMarkdown({
      raw: readable,
      docTitle: '李品超个人简介、技能栈、工作履历与联系方式',
      category: '个人履历',
      url: '/about',
      sourceName: 'profile',
    }));
  }

  // 4. 本网站自身研发复盘文档
  const siteDoc = path.join(ROOT, 'docs', '网站研发全记录与架构演进复盘.md');
  if (fs.existsSync(siteDoc)) {
    const raw = fs.readFileSync(siteDoc, 'utf8');
    docs.push(chunkMarkdown({
      raw,
      docTitle: '个人技术站架构与 MuJoCo/Rust-WASM 研发复盘',
      category: '本站架构',
      url: '/projects',
      sourceName: 'site-postmortem',
    }));
  }

  // 5. 本地白名单增量语料（仅在本地存在 .kb-local.json 时加载并自动脱敏）
  for (const item of localCfg.kbWhitelist || []) {
    if (item.file && fs.existsSync(item.file)) {
      const raw = fs.readFileSync(item.file, 'utf8');
      docs.push(chunkMarkdown({
        raw,
        docTitle: item.title,
        category: item.category,
        url: item.url,
        sourceName: item.sourceName,
      }));
    }
  }

  return docs;
}

async function fetchEmbeddings(texts) {
  if (!API_KEY) {
    console.warn('[kb-index] 未检测到 DASHSCOPE_API_KEY，跳过向量生成（降级为纯 BM25 索引）');
    return null;
  }

  const vectors = [];
  const batchSize = 10;
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize).map((t) => t.slice(0, 1800));
    const headers = {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    };
    if (WORKSPACE) headers['X-DashScope-WorkSpace'] = WORKSPACE;
    const res = await fetch(`${BASE_URL}/embeddings`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: batch,
        dimensions: EMBEDDING_DIMS,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Embedding API 失败 (${res.status}): ${errText}`);
    }
    const json = await res.json();
    const sorted = json.data.sort((a, b) => a.index - b.index);
    for (const item of sorted) {
      vectors.push(item.embedding.map((v) => Math.round(v * 10000) / 10000));
    }
    process.stdout.write(`\r[kb-index] Embedding 进度: ${Math.min(i + batchSize, texts.length)}/${texts.length}`);
  }
  process.stdout.write('\n');
  return vectors;
}

async function main() {
  console.log('[kb-index] 正在扫描脱敏语料并构建树状切片...');
  const docs = collectSources();
  const allChunks = docs.flatMap((d) => d.chunks);

  const violations = [];
  for (const ch of allChunks) {
    for (const re of FORBIDDEN_PATTERNS) {
      const m = ch.contextualText.match(re);
      if (m) {
        violations.push({ id: ch.id, match: m[0] });
      }
    }
  }
  if (violations.length > 0) {
    console.error('[kb-index] 敏感词审计失败，已中止构建：', violations.slice(0, 10));
    process.exit(1);
  }
  console.log(`[kb-index] 敏感词审计通过 (0 违规)，共解析 ${docs.length} 篇文档，切分 ${allChunks.length} 个语义切片。`);

  const embeddings = await fetchEmbeddings(allChunks.map((c) => c.contextualText));

  const indexPayload = {
    version: 1,
    builtAt: new Date().toISOString(),
    embeddingModel: embeddings ? EMBEDDING_MODEL : null,
    embeddingDims: embeddings ? EMBEDDING_DIMS : 0,
    docTree: docs.map((d) => ({
      title: d.docTitle,
      category: d.category,
      url: d.url,
      headings: d.headings,
    })),
    chunks: allChunks.map((c, idx) => ({
      id: c.id,
      docTitle: c.docTitle,
      category: c.category,
      url: c.url,
      breadcrumb: c.breadcrumb,
      sectionTitle: c.sectionTitle,
      content: c.content,
      searchTerms: tokenizeForSearch(`${c.breadcrumb} ${c.content}`),
      embedding: embeddings ? embeddings[idx] : null,
    })),
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(indexPayload), 'utf8');
  const sizeKB = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
  console.log(`[kb-index] 索引已生成: ${OUT_FILE} (${sizeKB} KB, vectors=${Boolean(embeddings)})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
