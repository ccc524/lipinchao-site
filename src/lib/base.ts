/**
 * 统一处理本地根路径 (`/`) 与云服务器子路径共存 (`/me`) 的 URL 前缀拼接。
 * 通过构建期环境变量 `SITE_BASE` (映射为 `import.meta.env.BASE_URL`) 自动驱动。
 */
export const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');

export function withBase(path: string): string {
  if (!path || !path.startsWith('/')) return path;
  if (!BASE) return path;
  if (path === '/') return `${BASE}/`;
  if (path === BASE || path.startsWith(`${BASE}/`)) return path;
  return `${BASE}${path}`;
}

export function stripBase(pathname: string): string {
  const clean = pathname.replace(/\/$/, '') || '/';
  if (!BASE) return clean;
  if (clean === BASE) return '/';
  if (clean.startsWith(`${BASE}/`)) return clean.slice(BASE.length) || '/';
  return clean;
}
