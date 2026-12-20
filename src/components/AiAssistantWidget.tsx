import React, { useEffect, useRef, useState } from 'react';
import { withBase } from '../lib/base';

interface SourceItem {
  title: string;
  section: string;
  category: string;
  url: string;
}

interface AttachedDoc {
  name: string;
  ext: string;
  chars: number;
  text: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  images?: string[];
  files?: AttachedDoc[];
  sources?: SourceItem[];
  streaming?: boolean;
  error?: boolean;
}

interface Props {
  paper?: boolean;
}

const STORAGE_KEY = 'lpc_ai_assistant_history_v1';
const QUICK_PROMPTS = [
  '30 秒总结李品超的核心竞争力与适配岗位',
  '他在宇树 G1 人形机器人项目里独立扛了哪些硬核工作？',
  '从 0 到 1 交付 15 台桌面机器人，他的工程亮点是什么？',
];

/**
 * 浏览器端轻量化图片压缩（最长边 1024px，JPEG 0.82），兼顾多模态识图清晰度与传输速度
 */
function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const maxSide = 1024;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const scale = maxSide / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 极简安全 Markdown 渲染器（支持加粗、行内代码、站内/外链、无序列表与分段）
 */
function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:\/[^\s)]+|https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={keyIdx++} className="font-semibold text-white">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={keyIdx++}
          className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-[#7ae0c6]"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('[')) {
      const linkMatch = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const isExternal = linkMatch[2].startsWith('http');
        const resolvedHref = isExternal ? linkMatch[2] : withBase(linkMatch[2]);
        tokens.push(
          <a
            key={keyIdx++}
            href={resolvedHref}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className="underline decoration-[#4cc3a6]/60 underline-offset-2 text-[#6ee0c4] hover:text-white transition-colors"
          >
            {linkMatch[1]}
          </a>
        );
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${keyBase}`} className="my-1.5 space-y-1 pl-4 list-disc marker:text-[#4cc3a6]/70">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(i);
      return;
    }
    if (/^[-*•]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*•]\s+/, ''));
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^\d+\.\s+/, ''));
      return;
    }
    flushList(i);
    if (/^#{1,4}\s+/.test(line)) {
      blocks.push(
        <p key={`h-${i}`} className="mt-2 mb-1 font-semibold text-white">
          {renderInline(line.replace(/^#{1,4}\s+/, ''))}
        </p>
      );
    } else {
      blocks.push(
        <p key={`p-${i}`} className="my-1 leading-relaxed">
          {renderInline(line)}
        </p>
      );
    }
  });
  flushList(lines.length);

  return <div className="space-y-0.5 break-words">{blocks}</div>;
}

/**
 * 原创治愈系萌宠矢量玩偶 SVG（软萌云朵小猫 + 青色机器人项圈徽章）
 */
function CuteMascotSvg({ waving = false }: { waving?: boolean }) {
  return (
    <svg
      viewBox="0 0 96 96"
      className="h-[68px] w-[68px] select-none drop-shadow-[0_8px_16px_rgba(0,0,0,0.28)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="petBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e8f3f1" />
        </linearGradient>
        <linearGradient id="petEar" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffd1dc" />
          <stop offset="100%" stopColor="#f9a8c0" />
        </linearGradient>
        <linearGradient id="petAccent" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#5de0be" />
          <stop offset="100%" stopColor="#2ca68a" />
        </linearGradient>
      </defs>

      {/* 底部轻盈悬浮阴影 */}
      <ellipse cx="48" cy="88" rx="22" ry="4.5" fill="rgba(15, 23, 42, 0.22)" />

      {/* 摇摆小尾巴 */}
      <path
        className="mascot-tail-wag"
        d="M72 68 C84 65, 89 54, 83 47 C79 43, 74 48, 76 54 C77 58, 74 62, 69 63"
        fill="none"
        stroke="#e8f3f1"
        strokeWidth="6.5"
        strokeLinecap="round"
      />

      {/* 身体与头部整体（云朵团子轮廓） */}
      <g className="mascot-float">
        {/* 小天线/能量芽，悄悄呼应具身智能站 */}
        <path d="M48 18 L48 11" stroke="#4cc3a6" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="48" cy="9.5" r="3.4" fill="url(#petAccent)" />

        {/* 左耳 */}
        <path
          d="M24 37 C20 20, 29 14, 39 24 Z"
          fill="url(#petBody)"
          stroke="#cbd8d6"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M26.5 33 C24.5 23, 29.5 19.5, 35.5 25.5 Z" fill="url(#petEar)" />

        {/* 右耳 */}
        <path
          d="M72 37 C76 20, 67 14, 57 24 Z"
          fill="url(#petBody)"
          stroke="#cbd8d6"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M69.5 33 C71.5 23, 66.5 19.5, 60.5 25.5 Z" fill="url(#petEar)" />

        {/* 圆润脸蛋 + 团子身体 */}
        <path
          d="M21 52 C21 31, 31 22, 48 22 C65 22, 75 31, 75 52 C75 71, 64 81, 48 81 C32 81, 21 71, 21 52 Z"
          fill="url(#petBody)"
          stroke="#cbd8d6"
          strokeWidth="1.6"
        />

        {/* 额头萌系三道浅青斑纹 */}
        <path d="M48 23.5 L48 29" stroke="#7dd8c2" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M42.5 24.5 L43.8 29" stroke="#7dd8c2" strokeWidth="1.9" strokeLinecap="round" />
        <path d="M53.5 24.5 L52.2 29" stroke="#7dd8c2" strokeWidth="1.9" strokeLinecap="round" />

        {/* 左眼（带眨眼动效与高光） */}
        <g className="mascot-eye">
          <ellipse cx="36.5" cy="46.5" rx="4.4" ry="5.2" fill="#1e242b" />
          <circle cx="38" cy="44.5" r="1.7" fill="#ffffff" />
          <circle cx="35.2" cy="48.5" r="0.9" fill="#99f0da" />
        </g>

        {/* 右眼 */}
        <g className="mascot-eye">
          <ellipse cx="59.5" cy="46.5" rx="4.4" ry="5.2" fill="#1e242b" />
          <circle cx="61" cy="44.5" r="1.7" fill="#ffffff" />
          <circle cx="58.2" cy="48.5" r="0.9" fill="#99f0da" />
        </g>

        {/* 腮红 */}
        <ellipse cx="29.5" cy="53" rx="4.2" ry="2.4" fill="#ffb3c6" opacity="0.72" />
        <ellipse cx="66.5" cy="53" rx="4.2" ry="2.4" fill="#ffb3c6" opacity="0.72" />

        {/* 微笑猫嘴 */}
        <path
          d="M44 52.5 Q46 55.5 48 52.8 Q50 55.5 52 52.5"
          fill="none"
          stroke="#334155"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 青色小项圈 + 铃铛 */}
        <path
          d="M32 63 Q48 69 64 63"
          fill="none"
          stroke="url(#petAccent)"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <circle cx="48" cy="67.5" r="3.4" fill="#fbbf24" stroke="#d97706" strokeWidth="1" />

        {/* 左右小肉垫爪子（悬停时左爪抬起打招呼） */}
        <ellipse
          cx={waving ? '23' : '31'}
          cy={waving ? '60' : '71'}
          rx="5.5"
          ry="4.2"
          transform={waving ? 'rotate(-28 23 60)' : 'rotate(-10 31 71)'}
          fill="#ffffff"
          stroke="#cbd8d6"
          strokeWidth="1.5"
        />
        <ellipse
          cx="65"
          cy="71"
          rx="5.5"
          ry="4.2"
          transform="rotate(10 65 71)"
          fill="#ffffff"
          stroke="#cbd8d6"
          strokeWidth="1.5"
        />
      </g>
    </svg>
  );
}

export default function AiAssistantWidget({ paper = false }: Props) {
  const [isPaper, setIsPaper] = useState(paper);
  const [open, setOpen] = useState(false);
  const [showBubble, setShowBubble] = useState(true);
  const [hoverMascot, setHoverMascot] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<AttachedDoc[]>([]);
  const [parsingFileName, setParsingFileName] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [dragOverFile, setDragOverFile] = useState(false);
  const dragDepthRef = useRef(0);

  // 可拖动窗口位置（null 表示使用默认右下停靠位置，拖拽后切换为 left/top 自由定位）
  const [winPos, setWinPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ dragging: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  const panelRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 从 sessionStorage 恢复当前会话（跨页面跳转不丢聊天记录），并在 ClientRouter 切页时同步浅色/深色背景状态
  useEffect(() => {
    const syncTheme = () => {
      setIsPaper(document.body.classList.contains('bg-paper'));
    };
    syncTheme();
    document.addEventListener('astro:page-load', syncTheme);
    return () => document.removeEventListener('astro:page-load', syncTheme);
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setMessages(parsed.slice(-20));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      const serializable = messages
        .filter((m) => !m.streaming)
        .slice(-16)
        .map((m) => ({
          ...m,
          images: undefined,
          files: m.files?.map((f) => ({ ...f, text: '' })),
        })); // 图片与长文档正文不撑爆 sessionStorage
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // ignore
    }
  }, [messages]);

  // 自动滚动到底部
  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, open]);

  // 窗口尺寸变化时确保拖拽浮窗不会跑出视口
  useEffect(() => {
    const handleResize = () => {
      setWinPos((prev) => {
        if (!prev || !panelRef.current) return prev;
        const rect = panelRef.current.getBoundingClientRect();
        const maxX = Math.max(12, window.innerWidth - rect.width - 12);
        const maxY = Math.max(12, window.innerHeight - rect.height - 12);
        return {
          x: Math.min(Math.max(12, prev.x), maxX),
          y: Math.min(Math.max(12, prev.y), maxY),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // 标题栏指针拖拽逻辑
  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    setWinPos({ x: rect.left, y: rect.top });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging || !panelRef.current) return;
    const rect = panelRef.current.getBoundingClientRect();
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    const maxX = Math.max(12, window.innerWidth - rect.width - 12);
    const maxY = Math.max(12, window.innerHeight - rect.height - 12);
    setWinPos({
      x: Math.min(Math.max(12, dragStateRef.current.originX + dx), maxX),
      y: Math.min(Math.max(12, dragStateRef.current.originY + dy), maxY),
    });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    dragStateRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleIncomingFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setUploadNotice(null);

    const imageFiles = arr.filter((f) => f.type.startsWith('image/'));
    const docFiles = arr.filter((f) => !f.type.startsWith('image/'));

    // 1. 处理图片文件
    if (imageFiles.length > 0) {
      const remain = Math.max(0, 3 - pendingImages.length);
      const compressed: string[] = [];
      for (const f of imageFiles.slice(0, remain)) {
        try {
          compressed.push(await compressImageFile(f));
        } catch {
          setUploadNotice(`图片 ${f.name} 读取失败`);
        }
      }
      if (compressed.length > 0) {
        setPendingImages((prev) => [...prev, ...compressed].slice(0, 3));
      }
    }

    // 2. 处理 JD 文档（TXT / MD 前端直读；PDF / DOCX 调后端轻量解析）
    if (docFiles.length > 0) {
      const remainDocs = Math.max(0, 2 - pendingFiles.length);
      if (remainDocs === 0) {
        setUploadNotice('单次最多附带 2 份文档，可先发送或移除后再拖入。');
        return;
      }

      for (const f of docFiles.slice(0, remainDocs)) {
        const lowerName = f.name.toLowerCase();
        const ext = (lowerName.split('.').pop() || '').toLowerCase();

        if (ext === 'txt' || ext === 'md' || ext === 'csv') {
          try {
            const raw = (await f.text()).replace(/\r\n/g, '\n').trim();
            if (!raw) {
              setUploadNotice(`${f.name} 内容为空。`);
              continue;
            }
            setPendingFiles((prev) => [
              ...prev,
              { name: f.name, ext: ext.toUpperCase(), chars: raw.length, text: raw.slice(0, 8000) },
            ]);
          } catch {
            setUploadNotice(`读取 ${f.name} 失败。`);
          }
          continue;
        }

        if (ext === 'pdf' || ext === 'docx' || ext === 'doc') {
          setParsingFileName(f.name);
          try {
            const form = new FormData();
            form.append('file', f);
            const res = await fetch(withBase('/api/parse-file'), { method: 'POST', body: form });
            const data = await res.json();
            if (!res.ok) {
              setUploadNotice(data?.error || `解析 ${f.name} 失败`);
            } else {
              setPendingFiles((prev) => [
                ...prev,
                {
                  name: data.name || f.name,
                  ext: data.ext || ext.toUpperCase(),
                  chars: data.chars || data.text?.length || 0,
                  text: data.text,
                },
              ]);
            }
          } catch {
            setUploadNotice(`解析 ${f.name} 失败，请确认本地后端已启动。`);
          } finally {
            setParsingFileName(null);
          }
        } else {
          setUploadNotice(`暂不支持 .${ext || '未知'} 格式，请拖入 PDF / Word(.docx) / TXT / 截图。`);
        }
      }
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles = items
      .filter((it) => it.kind === 'file')
      .map((it) => it.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (pastedFiles.length > 0) {
      e.preventDefault();
      await handleIncomingFiles(pastedFiles);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText !== undefined ? overrideText : input).trim();
    const imagesToSend = overrideText !== undefined ? [] : pendingImages;
    const filesToSend = overrideText !== undefined ? [] : pendingFiles;
    if ((!text && imagesToSend.length === 0 && filesToSend.length === 0) || isSending || parsingFileName) {
      return;
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      images: imagesToSend.length ? imagesToSend : undefined,
      files: filesToSend.length ? filesToSend : undefined,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      streaming: true,
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, assistantPlaceholder]);
    if (overrideText === undefined) {
      setInput('');
      setPendingImages([]);
      setPendingFiles([]);
      setUploadNotice(null);
    }
    setIsSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(withBase('/api/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: nextHistory.slice(-10).map((m) => ({
            role: m.role,
            text: m.text,
            images: m.images,
            files: m.files?.map((f) => ({ name: f.name, text: f.text })),
          })),
        }),
      });

      if (!res.ok || !res.body) {
        let errMsg = `服务暂不可用 (${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) errMsg = j.error;
        } catch {
          // keep fallback
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, text: errMsg, streaming: false, error: true } : m
          )
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = '';
            continue;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (line.startsWith('data:')) {
            const payloadStr = line.slice(5).trim();
            try {
              const payload = JSON.parse(payloadStr);
              if (currentEvent === 'sources' && Array.isArray(payload)) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === assistantId ? { ...m, sources: payload } : m))
                );
              } else if (currentEvent === 'delta' && typeof payload?.content === 'string') {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, text: m.text + payload.content } : m
                  )
                );
              } else if (currentEvent === 'error') {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? {
                          ...m,
                          text: payload?.message || '回复中断，请稍后重试。',
                          streaming: false,
                          error: true,
                        }
                      : m
                  )
                );
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
      );
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: '连接 AI 助手服务失败，请确认本地检索后端已启动（npm run chat:dev）。',
                  streaming: false,
                  error: true,
                }
              : m
          )
        );
      }
    } finally {
      setIsSending(false);
      abortRef.current = null;
    }
  };

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setShowBubble(false);
      return next;
    });
  };

  const clearHistory = () => {
    abortRef.current?.abort();
    setMessages([]);
    setIsSending(false);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const panelStyle: React.CSSProperties = winPos
    ? { left: `${winPos.x}px`, top: `${winPos.y}px` }
    : { right: '20px', bottom: '104px' };

  return (
    <>
      {/* 1. 右侧固定萌宠玩偶 + 引导气泡（不随页面滚动移动，无遮罩不挡正文） */}
      <div
        className="fixed right-3 bottom-6 z-40 flex items-end gap-2 pointer-events-none"
        aria-live="polite"
      >
        {showBubble && !open && (
          <div
            className={`pointer-events-auto relative mb-4 flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs shadow-lg backdrop-blur-md transition-all ${
              isPaper
                ? 'border-zinc-200/90 bg-white/95 text-zinc-700 shadow-zinc-900/10'
                : 'border-white/12 bg-[#171c22]/92 text-zinc-100 shadow-black/40'
            }`}
          >
            <button
              type="button"
              onClick={toggleOpen}
              className="text-left leading-snug hover:text-[#4cc3a6] transition-colors cursor-pointer"
            >
              有问题可以点击我询问哦
            </button>
            <button
              type="button"
              onClick={() => setShowBubble(false)}
              aria-label="关闭提示气泡"
              className="ml-0.5 rounded-full p-0.5 text-zinc-400 hover:text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              ×
            </button>
            {/* 指向右侧萌宠的小尖角 */}
            <span
              className={`absolute -right-1.5 bottom-3 h-2.5 w-2.5 rotate-45 border-r border-t ${
                isPaper ? 'border-zinc-200/90 bg-white/95' : 'border-white/12 bg-[#171c22]'
              }`}
            />
          </div>
        )}

        <button
          type="button"
          onClick={toggleOpen}
          onMouseEnter={() => setHoverMascot(true)}
          onMouseLeave={() => setHoverMascot(false)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            setOpen(true);
            setShowBubble(false);
            if (e.dataTransfer?.files?.length) {
              handleIncomingFiles(e.dataTransfer.files);
            }
          }}
          aria-label={open ? '收起 AI 知识库助手' : '打开 AI 知识库助手'}
          title="点击唤醒或直接拖入 JD 文件（PDF / Word / TXT / 截图）"
          className="pointer-events-auto group relative flex items-center justify-center rounded-full p-1 transition-transform duration-200 hover:scale-105 active:scale-95 focus:outline-none cursor-pointer"
        >
          <CuteMascotSvg waving={hoverMascot || open} />
          <span
            className="absolute right-1.5 bottom-2 h-2.5 w-2.5 rounded-full bg-[#4cc3a6] ring-2 ring-[#0e1013]"
            title="AI 助手在线"
          />
        </button>
      </div>

      {/* 2. 可随意拖动的非模态 AI 对话浮窗（无背景遮罩，浏览正文完全不受影响） */}
      {open && (
        <div
          ref={panelRef}
          style={panelStyle}
          onDragEnter={(e) => {
            e.preventDefault();
            dragDepthRef.current += 1;
            setDragOverFile(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
            if (dragDepthRef.current === 0) setDragOverFile(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            dragDepthRef.current = 0;
            setDragOverFile(false);
            if (e.dataTransfer?.files?.length) {
              handleIncomingFiles(e.dataTransfer.files);
            }
          }}
          className={`fixed z-50 flex h-[520px] max-h-[calc(100vh-32px)] w-[376px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border bg-[#13171d]/96 text-[#eceff3] shadow-[0_20px_60px_rgba(0,0,0,0.55)] backdrop-blur-xl transition-colors ${
            dragOverFile ? 'border-[#4cc3a6] ring-2 ring-[#4cc3a6]/50' : 'border-white/12'
          }`}
        >
          {/* 拖拽文件悬停高亮提示层 */}
          {dragOverFile && (
            <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#4cc3a6] bg-[#0e1318]/92 px-6 text-center backdrop-blur-sm">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#4cc3a6]/15 text-[#6ee0c4]">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 16V4m0 0l-4 4m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <p className="text-sm font-medium text-white">松手即可上传 JD 文档或截图</p>
              <p className="text-xs text-[#949ca8]">支持 PDF · Word (.docx) · TXT · MD · 图片</p>
            </div>
          )}
          {/* 顶部拖拽标题栏 */}
          <div
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            className="flex cursor-grab active:cursor-grabbing select-none items-center justify-between border-b border-white/10 bg-[#181d25]/95 px-4 py-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4cc3a6]/15 border border-[#4cc3a6]/35 text-xs font-semibold text-[#6ee0c4]">
                AI
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-medium text-white truncate">
                  <span>李品超 · 面试助手</span>
                  <span className="rounded bg-[#4cc3a6]/15 px-1.5 py-0.5 text-[10px] font-normal text-[#6ee0c4]">
                    多模态
                  </span>
                </div>
                <p className="text-[11px] text-[#949ca8] truncate">
                  按住顶部可拖动 · 直接拖入 PDF / Word / TXT / 截图
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  title="清空当前对话"
                  className="rounded-lg px-2 py-1 text-[11px] text-[#949ca8] hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
                >
                  清空
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="最小化聊天窗口"
                title="收起窗口"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#949ca8] hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
              >
                —
              </button>
            </div>
          </div>

          {/* 消息滚动区 */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 text-[13px]">
            {messages.length === 0 ? (
              <div className="space-y-3.5 pt-1">
                <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-[#cfd6df] leading-relaxed">
                  您好！我是李品超的专属面试助手，专为 HR 与面试官服务。您可以直接问我他的
                  <strong className="font-medium text-white">
                    项目职责、工程深度、核心优势
                  </strong>
                  ，或直接把
                  <strong className="font-medium text-white">
                    岗位 JD（PDF / Word / TXT / 截图）拖进窗口
                  </strong>
                  ，帮您快速核验匹配度。
                </div>
                <div className="space-y-1.5">
                  <p className="px-0.5 text-[11px] text-[#949ca8]">可以直接点选常问问题：</p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="block w-full rounded-xl border border-white/10 bg-[#1a2028] px-3 py-2 text-left text-xs text-[#dce2ea] hover:border-[#4cc3a6]/50 hover:bg-[#1e2630] hover:text-white transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                      m.role === 'user'
                        ? 'bg-[#2b7a67] text-white rounded-br-sm'
                        : m.error
                          ? 'border border-[#d9825b]/40 bg-[#d9825b]/10 text-[#f3b699] rounded-bl-sm'
                          : 'border border-white/10 bg-[#1b2129] text-[#dde3eb] rounded-bl-sm'
                    }`}
                  >
                    {m.images && m.images.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {m.images.map((src, idx) => (
                          <img
                            key={idx}
                            src={src}
                            alt="上传图片"
                            className="h-20 w-20 rounded-lg border border-white/15 object-cover"
                          />
                        ))}
                      </div>
                    )}

                    {m.files && m.files.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {m.files.map((f, idx) => (
                          <div
                            key={idx}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/20 px-2 py-1 text-[11px] text-white"
                          >
                            <span className="rounded bg-white/15 px-1 py-0.5 font-mono text-[10px]">
                              {f.ext}
                            </span>
                            <span className="max-w-[160px] truncate">{f.name}</span>
                            <span className="text-white/70">{f.chars}字</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {m.text || (m.files?.length ? '（已上传 JD 文档，请评估候选人匹配度）' : '（已发送图片）')}
                      </p>
                    ) : m.text ? (
                      <SimpleMarkdown content={m.text} />
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#949ca8]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4cc3a6]" />
                        正在检索知识库并组织回答…
                      </span>
                    )}
                  </div>

                  {/* 站内可点击出处卡片 */}
                  {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
                    <div className="mt-1.5 flex max-w-[92%] flex-wrap gap-1.5">
                      {m.sources.map((s, idx) => (
                        <a
                          key={`${s.url}-${idx}`}
                          href={withBase(s.url)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#949ca8] hover:border-[#4cc3a6]/50 hover:text-[#6ee0c4] transition-colors"
                          title={`${s.category} · ${s.section}`}
                        >
                          <span>↗</span>
                          <span className="max-w-[145px] truncate">{s.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* 待发送附件预览区（文档 + 图片 + 解析状态/错误提示） */}
          {(pendingImages.length > 0 || pendingFiles.length > 0 || parsingFileName || uploadNotice) && (
            <div className="space-y-1.5 border-t border-white/8 bg-[#161b22] px-3.5 py-2">
              {uploadNotice && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#d9825b]/40 bg-[#d9825b]/10 px-2.5 py-1 text-[11px] text-[#f3b699]">
                  <span className="truncate">{uploadNotice}</span>
                  <button
                    type="button"
                    onClick={() => setUploadNotice(null)}
                    className="shrink-0 text-[#f3b699] hover:text-white cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              )}

              {parsingFileName && (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-[#6ee0c4]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4cc3a6]" />
                  正在解析文档 {parsingFileName}…
                </div>
              )}

              {pendingFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pendingFiles.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#4cc3a6]/35 bg-[#4cc3a6]/10 px-2 py-1 text-[11px] text-[#d6f5ec]"
                    >
                      <span className="rounded bg-[#4cc3a6]/25 px-1 py-0.5 font-mono text-[10px] text-[#7ae0c6]">
                        {f.ext}
                      </span>
                      <span className="max-w-[155px] truncate">{f.name}</span>
                      <span className="text-[#949ca8]">{f.chars}字</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="移除文档"
                        className="ml-0.5 text-[#949ca8] hover:text-white cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {pendingImages.length > 0 && (
                <div className="flex items-center gap-2">
                  {pendingImages.map((src, idx) => (
                    <div key={idx} className="relative">
                      <img
                        src={src}
                        alt="待发送图片"
                        className="h-12 w-12 rounded-lg border border-white/15 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPendingImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="移除图片"
                        className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900 text-[10px] text-white border border-white/25 hover:bg-red-500 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <span className="text-[11px] text-[#949ca8]">已附 {pendingImages.length}/3 张图</span>
                </div>
              )}
            </div>
          )}

          {/* 底部输入栏 */}
          <div className="border-t border-white/10 bg-[#161b22] p-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,.docx,.txt,.md"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleIncomingFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="flex items-end gap-2 rounded-xl border border-white/10 bg-[#0f1318] px-2.5 py-2 focus-within:border-[#4cc3a6]/60 transition-colors">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending || Boolean(parsingFileName)}
                title="拖入或点击上传 JD（支持 PDF / Word / TXT / 截图）"
                className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#949ca8] hover:bg-white/8 hover:text-[#6ee0c4] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="直接拖入 PDF/Word/TXT 格式 JD，或输入面试问题…"
                className="max-h-24 min-h-[26px] flex-1 resize-none bg-transparent text-[13px] leading-relaxed text-white placeholder:text-[#6e7784] focus:outline-none"
              />

              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={
                  isSending ||
                  Boolean(parsingFileName) ||
                  (!input.trim() && pendingImages.length === 0 && pendingFiles.length === 0)
                }
                className="mb-0.5 shrink-0 rounded-lg bg-[#4cc3a6] px-3 py-1 text-xs font-medium text-[#0e1013] hover:bg-[#5fd4b8] disabled:opacity-40 transition-colors cursor-pointer"
              >
                {isSending ? '评估中' : '发送'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
