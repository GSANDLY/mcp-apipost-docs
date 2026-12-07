#!/usr/bin/env node
import { authStatus } from './auth.js';

try {
  const status = await authStatus();
  console.log(JSON.stringify(status, null, 2));
  if (!status.credentialsPresent) {
    console.log('未发现可用登录凭据；需要认证的文档请先运行 npm run login。');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
