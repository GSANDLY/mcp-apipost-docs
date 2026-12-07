#!/usr/bin/env node
// 本地交互式登录：在可见浏览器中手动完成登录，脚本自动检测到凭据后保存会话。
//
// 两种运行方式：
//   1. 直接运行（需要允许 Playwright 通过管道启动浏览器）：
//        node src/login.js [登录URL]
//   2. 指定已启动浏览器的 CDP 端口（适用于受限环境/沙箱，也便于后台运行）：
//        APIPOST_CDP_PORT=9333 node src/login.js [登录URL]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { authStatus, hasApipostCredentials, loginUrl, saveAuthState, stateFilePath } from './auth.js';

const POLL_INTERVAL_MS = 2000;
const DEFAULT_LOGIN_TIMEOUT_MS = 10 * 60 * 1000; // 10 分钟内完成登录

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function login(options = {}) {
  const destination = stateFilePath();
  const cdpEndpoint = options.cdpEndpoint
    ?? (process.env.APIPOST_CDP_PORT ? `http://127.0.0.1:${process.env.APIPOST_CDP_PORT}` : undefined);

  let browser;
  let cleanup;
  if (cdpEndpoint) {
    browser = await chromium.connectOverCDP(cdpEndpoint);
    // 关闭时只断开连接，不由这里杀掉用户手动启动的浏览器进程。
    cleanup = () => browser.close();
  } else {
    browser = await chromium.launch({ headless: false, channel: 'chrome' });
    cleanup = () => browser.close();
  }

  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(loginUrl(options.url), { waitUntil: 'domcontentloaded', timeout: 30000 });

    const timeoutMs = options.timeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS;
    const deadline = Date.now() + timeoutMs;
    console.log('请在弹出的浏览器中手动登录 Apipost 文档；登录完成后会自动保存（最长等待 %d 分钟）。', Math.round(timeoutMs / 60000));

    let state = null;
    while (Date.now() < deadline) {
      state = await context.storageState();
      if (hasApipostCredentials(state)) break;
      await sleep(POLL_INTERVAL_MS);
    }

    if (!state || !hasApipostCredentials(state)) {
      throw new Error(`等待 ${Math.round(timeoutMs / 60000)} 分钟仍未检测到 Apipost 登录凭据，请确认已在浏览器中登录成功后重试`);
    }

    await saveAuthState(context, destination);
    const status = await authStatus(destination);
    console.log(`登录状态已保存到 ${destination}；文件包含敏感凭据，请勿分享或提交到 Git。`);
    return status;
  } finally {
    await cleanup();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  login({ url: process.argv[2] }).catch(error => {
    console.error(`登录失败：${error.message}`);
    process.exitCode = 1;
  });
}
