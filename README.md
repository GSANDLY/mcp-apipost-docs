# MCP Apipost Docs Server

一个 MCP（Model Context Protocol）服务器，能把 Apipost 在线接口文档解析成结构化 JSON，供 Agent 直接读取。

源码仓库：<https://github.com/GSANDLY/mcp-apipost-docs>

> **非官方项目**：与 Apipost 官方无任何关联，未获其授权或背书。
>
> **使用前请知悉**
> - 本项目依赖 `docs.apipost.net` 未公开的站内接口（`/doc/preview`、`/doc/details`）以及页面解锁后的 `authorization` 令牌。这些接口不属于 Apipost 对外承诺的开放 API，可能随时变更、限流或不可用；请遵守 Apipost 的服务条款与所在组织的合规要求，仅解析你有权访问的文档。
> - 解析结果会作为工具响应进入 Agent 上下文（可能被发送到模型服务商），响应示例与 Header 中常含真实的 Token、内网地址等内容，请勿把结果随意粘贴到 Issue、截图或公开聊天中。
> - `password` 参数由 MCP 客户端传入，会保留在客户端自身的工具调用日志/会话历史里；敏感文档请优先使用环境变量 `APIPOST_DOC_PASSWORD`，并自行评估客户端日志策略。

## 功能

- 接收 Apipost 文档链接，例如：
  - `https://docs.apipost.net/docs/detail/<issue_id>?target_id=<target_id>`
- 直接调用文档站自身的数据接口（不依赖脆弱的 DOM 抓取）：
  - `GET /doc/preview?issue_id=…` 取文档信息与完整目录树
  - `POST /doc/details` 取单个接口的完整定义（Header/Query/Path/Cookie 参数、请求体、响应示例）
- 支持两类独立的访问限制，按文档实际要求使用：
  - **文档访问密码**：工具参数 `password` 或环境变量 `APIPOST_DOC_PASSWORD`
  - **账号登录（可选）**：仅在文档要求已登录成员身份时，使用本机保存的登录态（`npm run login`）
- 优先复用本机已安装的 Chrome/Edge，不需要额外下载 Playwright 浏览器

## 安装

```bash
cd mcp-apipost-docs
npm install
```

浏览器按以下顺序自动选择：`APIPOST_CHROME_PATH` → 系统 Chrome → 系统 Edge → Playwright 自带 chromium。
只有在本机三者都没有时，才需要 `npx playwright install chromium`。

## 账号登录（可选，仅成员权限文档需要）

只有遇到**明确要求登录 Apipost 账号才能访问**的文档时，才需要在运行 MCP 服务的同一台电脑、同一系统用户账户下运行：

```bash
npm run login -- "https://docs.apipost.net/docs/detail/<issue_id>?target_id=<target_id>"
```

会打开可见的 Chrome。手动完成登录后脚本会自动检测到凭据并保存（无需按回车）。
登录凭据仅保存在本机用户目录 `~/.mcp-apipost-docs/auth.json`，**不会作为 MCP 参数或工具响应传给 Agent**；不要提交到 Git、复制给他人或粘贴到聊天。可以执行 `npm run auth:status` 检查登录状态（只显示是否存在、是否过期，不返回 Cookie/Token）。过期后再次运行 `npm run login` 即可。公开文档不登录也能读。

> 受限环境（沙箱内无法由 Playwright 直接拉起浏览器）可用调试端口方式：先手动启动
> `chrome.exe --remote-debugging-port=9333 --user-data-dir=<临时目录>`，
> 再执行 `APIPOST_CDP_PORT=9333 npm run login`。

## 文档访问密码

文档被设置了分享密码时，页面会跳到 `/docs/password/<issue_id>`。有两种用法：

1. 由 Agent 在调用时临时传入：`parse_apipost_doc(url, password="…")`
2. 预先放进 MCP 进程的环境变量 `APIPOST_DOC_PASSWORD`

临时传入的密码不会由本项目写入文件；环境变量属于持久配置，请妥善保管，配置备份或导出时可能包含它。未提供密码且文档要求密码时，工具会明确提示，不会伪造空结果。

## 运行

### 1. 作为 stdio MCP server（Claude Desktop、Cursor 等）

```json
{
  "mcpServers": {
    "apipost-docs": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-apipost-docs/src/index.js"]
    }
  }
}
```

Windows 下请把 `args` 中的路径写成转义后的绝对路径，例如 `C:\\path\\to\\mcp-apipost-docs\\src\\index.js`。

### 2. 工具

- `parse_apipost_doc`：读取接口文档；仅在本地存在账号登录态时自动复用，不要求先登录。
- `apipost_auth_status`：仅检查**可选的账号登录态**是否存在、是否包含未过期凭据；不检查文档访问密码，也不会返回 Cookie、Token 或本机文件路径。

当前仅支持 stdio 传输，不监听任何网络端口。

## 工具说明

### `parse_apipost_doc`

**输入参数**

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `url` | string | 是 | Apipost 文档完整地址 |
| `waitFor` | number | 否 | 等待页面渲染的最大毫秒数，默认 15000 |
| `includeResponseSchema` | boolean | 否 | 是否把响应示例解析成字段结构，默认 true |
| `password` | string | 否 | 文档访问密码；缺省读环境变量 `APIPOST_DOC_PASSWORD` |
| `targetId` | string | 否 | 指定接口的 target_id；默认取 URL 的 target_id，其次取目录树第一个接口 |
| `search` | string | 否 | 在目录中按名称/URL/方法检索接口，返回候选列表（含 targetId） |
| `includeTree` | boolean | 否 | 是否返回完整目录树，默认 false |

**返回示例**

```json
{
  "title": "查询订单列表",
  "method": "GET",
  "url": "/api/orders?page=1&size=20",
  "protocol": "http/1.1",
  "description": "",
  "tags": [],
  "headers": [],
  "query": [
    { "name": "page", "value": "1", "required": false, "type": "number", "description": "页码" }
  ],
  "path": [],
  "cookies": [],
  "requestBody": null,
  "responses": [
    { "status": 200, "name": "响应示例 1", "example": "{\"code\":200,...}", "fields": [] }
  ],
  "doc": { "issueId": "0123456789abcdef", "name": "示例项目", "project": "...", "branch": "main", "totalTargets": 42 },
  "selected": { "targetId": "fedcba9876543210", "fromRequestedLink": false, "requestedTargetId": "0011223344556677" },
  "tree": [{ "targetId": "fedcba9876543210", "name": "查询订单列表", "type": "api", "method": "GET", "url": "/api/orders?page=1&size=20", "parentId": "8899aabbccddeeff" }]
}
```

> `selected.fromRequestedLink` 为 `false` 表示链接里的 `target_id` 已不在当前文档树中（文档改版/该接口被移动），此时返回的是目录树里的第一个接口；用 `tree` 或 `search` 查到目标后，用 `targetId` 再调用一次即可。

## 调试

```bash
node parse-cli.js "https://docs.apipost.net/docs/detail/<issue_id>?target_id=<target_id>"
node scripts/manual-parse.mjs [doc-url]
npm run auth:status
```

## 注意事项

1. 需要联网，且能访问 `docs.apipost.net`。
2. 优先复用本机 Chrome/Edge；都没有时才需要下载 Playwright 浏览器。
3. 解析走文档站自身接口，页面大改版时一般无需调整选择器，只需核对 `/doc/preview`、`/doc/details` 的字段。
4. 可选的账号登录态保存在 `~/.mcp-apipost-docs/auth.json`，按用户隔离；请妥善保管，不要共享或提交。
5. 文档访问密码建议通过环境变量或调用参数传入，不要写进代码或提交到仓库。
