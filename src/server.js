/**
 * MCP Server 实现（仅 stdio transport）
 *
 * 用法：
 *   node src/server.js                    # stdio 模式（Claude Desktop / Cursor 等）
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { parseApipostDoc } from './parser.js';
import { authStatus } from './auth.js';

const TOOLS = [
  {
    name: 'parse_apipost_doc',
    description:
      '解析 Apipost 在线接口文档，返回接口名称、请求方法、URL、Header、Query/Path 参数、请求体、响应示例等结构化信息。',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description:
            'Apipost 文档完整地址，例如 https://docs.apipost.net/docs/detail/xxx?target_id=yyy',
        },
        waitFor: {
          type: 'number',
          description: '等待页面渲染的最大毫秒数，默认 15000',
        },
        includeResponseSchema: {
          type: 'boolean',
          description: '是否解析响应字段结构，默认 true',
        },
        password: {
          type: 'string',
          description:
            '文档访问密码（仅文档开启访问密码时需要）。也可由环境变量 APIPOST_DOC_PASSWORD 提供；不会写入任何文件。',
        },
        targetId: {
          type: 'string',
          description:
            '只解析指定接口的 target_id；默认取文档 URL 的 target_id，其次取目录树中的第一个接口。',
        },
        search: {
          type: 'string',
          description:
            '在文档目录中按名称/URL/方法检索接口，返回匹配的候选列表（含 targetId），用于链接里的 target_id 失效时定位接口。',
        },
        includeTree: {
          type: 'boolean',
          description: '是否返回完整目录树（大文档可能很长，默认 false）。',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'apipost_auth_status',
    description: '检查本机是否存在可用于读取 Apipost 文档的登录状态（不返回 Cookie 或 Token）。',
    inputSchema: { type: 'object', properties: {} },
  },
];

function createServer() {
  const server = new Server(
    { name: 'mcp-apipost-docs', version: '1.1.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (!TOOLS.some(tool => tool.name === name)) {
      throw new Error(`未知工具: ${name}`);
    }

    try {
      const result = name === 'apipost_auth_status'
        ? await authStatus()
        : await parseApipostDoc(args.url, {
            waitFor: args.waitFor,
            includeResponseSchema: args.includeResponseSchema,
            password: args.password,
            targetId: args.targetId,
            search: args.search,
            includeTree: args.includeTree,
          });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({ error: err.message }),
          },
        ],
      };
    }
  });

  return server;
}

async function runStdio() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('MCP Apipost Docs stdio server started');
}

runStdio().catch((err) => {
  console.error('Server error:', err);
  process.exit(1);
});
