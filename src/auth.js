import { chmod, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const DEFAULT_STATE_FILE = join(homedir(), '.mcp-apipost-docs', 'auth.json');
const DOCUMENT_HOST = 'docs.apipost.net';

export function documentUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('无效的 Apipost 文档 URL');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== DOCUMENT_HOST ||
      !/^\/docs\/detail\/[\w-]+\/?$/.test(parsed.pathname)) {
    throw new Error('仅允许 https://docs.apipost.net/docs/detail/... 的文档地址');
  }
  return parsed.href;
}

export function loginUrl(value = `https://${DOCUMENT_HOST}/`) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('无效的登录 URL');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== DOCUMENT_HOST) {
    throw new Error('登录 URL 必须位于 https://docs.apipost.net');
  }
  return parsed.href;
}

export function stateFilePath() {
  return resolve(process.env.APIPOST_STORAGE_STATE || DEFAULT_STATE_FILE);
}

export async function readAuthState(path = stateFilePath()) {
  try {
    const state = JSON.parse(await readFile(path, 'utf8'));
    if (!state || !Array.isArray(state.cookies) || !Array.isArray(state.origins)) {
      throw new Error('登录文件不是 Playwright storageState 格式');
    }
    return state;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`读取登录文件失败（${basename(path)}）：${error.message}`);
  }
}

export function hasApipostCredentials(state) {
  if (!state) return false;
  return state.cookies.some(cookie =>
    /(^|\.)apipost\.(net|cn)$/.test(cookie.domain?.replace(/^\./, '') || '') &&
    (cookie.expires === -1 || cookie.expires > Date.now() / 1000)
  ) || state.origins.some(origin =>
    /^https:\/\/([a-z0-9-]+\.)?apipost\.(net|cn)$/.test(origin.origin) &&
    origin.localStorage?.length > 0
  );
}

export async function saveAuthState(context, path = stateFilePath()) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  // 不保存 IndexedDB：目前只需要 cookie/localStorage，减少凭据暴露面。
  const content = JSON.stringify(await context.storageState(), null, 2);
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, content, { mode: 0o600, flag: 'wx' });
  await chmod(temp, 0o600);
  await rename(temp, path);
  // Windows 上仅 chmod 不构成可靠的 ACL 保护：文档明确提醒勿共享该文件。
  return path;
}

export async function authStatus(path = stateFilePath()) {
  const state = await readAuthState(path);
  return {
    configured: Boolean(state),
    credentialsPresent: hasApipostCredentials(state),
    // 不返回完整路径：工具响应会进入 Agent 上下文，避免泄露本机用户目录名。
    // 不返回 Cookie、LocalStorage 或 Token。
    updatedAt: state ? (await stat(path)).mtime.toISOString() : null,
  };
}
