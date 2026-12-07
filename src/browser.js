import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const KNOWN_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

/**
 * 找本机可用的 Chromium 内核。优先用系统已安装的 Chrome/Edge，
 * 避免依赖 Playwright 自带浏览器包（未下载时会直接报错）。
 */
export function findSystemBrowser() {
  if (process.env.APIPOST_CHROME_PATH && existsSync(process.env.APIPOST_CHROME_PATH)) {
    return process.env.APIPOST_CHROME_PATH;
  }
  const known = KNOWN_PATHS.find(existsSync);
  if (known) return known;

  // 退回 Playwright 已下载的 chromium（版本可能与本机 Playwright 不一致，但可显式指定）
  const root = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright');
  try {
    const candidates = readdirSync(root)
      .filter(name => name.startsWith('chromium-'))
      .sort()
      .reverse()
      .map(name => join(root, name, 'chrome-win64', 'chrome.exe'))
      .filter(existsSync);
    if (candidates.length) return candidates[0];
  } catch {
    // 目录不存在时忽略
  }
  return undefined;
}

/**
 * 启动浏览器：优先系统 Chrome/Edge；没有则用 Playwright 自带浏览器。
 */
export async function launchBrowser(options = {}) {
  const executablePath = findSystemBrowser();
  if (executablePath) {
    return chromium.launch({ headless: true, executablePath, ...options });
  }
  return chromium.launch({ headless: true, ...options });
}
