#!/usr/bin/env node
/**
 * 独立命令行解析器，不依赖 MCP SDK，仅用于快速测试 Playwright 解析效果。
 */
import { parseApipostDoc } from './src/parser.js';

const url = process.argv[2];
if (!url) {
  console.error('Usage: node parse-cli.js <apipost-doc-url>');
  process.exit(1);
}

parseApipostDoc(url, { waitFor: 10000, includeResponseSchema: true })
  .then((result) => {
    console.log(JSON.stringify(result, null, 2));
  })
  .catch((err) => {
    console.error('Error:', err.message);
    process.exit(1);
  });
