/**
 * Apipost 文档解析器
 *
 * 走文档站自己的数据接口，而不是抓 DOM：
 *   1. GET  /doc/preview?issue_id=...        文档信息 + 完整目录树（415 个节点）
 *   2. POST /doc/details {issue_id,target_ids}  单个接口的完整定义（含 request/response）
 *
 * 密码文档（/docs/password/...）需要先提交访问密码，页面会用解锁后拿到的
 * authorization 令牌请求上述接口，这里复用同一个令牌。
 */
import { documentUrl, readAuthState } from './auth.js';
import { launchBrowser } from './browser.js';

export const PASSWORD_REQUIRED = 'PASSWORD_REQUIRED';

/**
 * @param {string} url Apipost 文档地址
 * @param {object} options
 * @param {number} [options.waitFor] 等待渲染/取数的超时毫秒数
 * @param {boolean} [options.includeResponseSchema] 是否解析响应字段结构
 * @param {string} [options.password] 文档访问密码（也可用环境变量 APIPOST_DOC_PASSWORD）
 * @param {string} [options.targetId] 只解析指定接口；默认取 URL 的 target_id，其次取第一个接口
 */
export async function parseApipostDoc(url, options = {}) {
  const { waitFor = 15000, includeResponseSchema = true } = options;
  const password = options.password || process.env.APIPOST_DOC_PASSWORD || '';
  const safeUrl = documentUrl(url);
  const parsed = new URL(safeUrl);
  const issueId = parsed.pathname.split('/').filter(Boolean).pop();
  const urlTargetId = parsed.searchParams.get('target_id') || '';

  const savedState = await readAuthState();
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      ...(savedState ? { storageState: savedState } : {}),
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    let token = '';
    page.on('request', req => {
      if (!req.url().startsWith('https://docs.apipost.net/')) return;
      const auth = req.headers().authorization;
      if (auth) token = auth;
    });

    await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: waitFor }).catch(() => {});

    // 密码文档：先解锁，否则后续接口只会返回「此文档已开启权限认证」
    if (page.url().includes('/docs/password/')) {
      if (!password) {
        const err = new Error(
          '该 Apipost 文档需要访问密码：请让用户提供密码，并通过 password 参数（或环境变量 APIPOST_DOC_PASSWORD）传入'
        );
        err.code = PASSWORD_REQUIRED;
        throw err;
      }
      await page.locator('input[placeholder="请输入密码"]').fill(password);
      await page.getByRole('button', { name: '立即查看' }).click();
      await page
        .waitForURL(u => !u.href.includes('/docs/password/'), { timeout: 30000 })
        .catch(() => {});
      await page.waitForLoadState('networkidle', { timeout: waitFor }).catch(() => {});
      if (page.url().includes('/docs/password/')) {
        throw new Error('文档密码不正确或已失效，请确认后重试');
      }
    }

    const { doc, tree } = await fetchTree(page, issueId, token);
    if (!tree.length) {
      throw new Error('未取到文档目录：可能没有访问权限，或该文档为空');
    }

    const requestedTarget = options.targetId || urlTargetId;
    const matched = requestedTarget && tree.some(n => n.target_id === requestedTarget);
    const targetId = (matched && requestedTarget) || tree.find(n => isApi(n))?.target_id || '';
    if (!targetId) throw new Error('文档中没有可解析的接口');

    const detail = await fetchDetail(page, issueId, targetId, token);
    if (!detail) throw new Error('未取到接口详情，可能没有该接口的访问权限');

    const result = normalizeDetail(detail, includeResponseSchema);
    result.doc = {
      issueId,
      name: doc?.name || '',
      project: doc?.project_name || '',
      branch: doc?.branch_name || '',
      totalTargets: tree.length,
    };
    // 说明解析的是哪个接口，避免「链接里的 target_id 已失效」时误以为拿错了
    result.selected = {
      targetId,
      fromRequestedLink: Boolean(matched),
      requestedTargetId: requestedTarget || '',
    };
    // 目录树默认不返回（415 条会撑爆上下文）：按需 includeTree，或按 search 关键词检索
    const search = String(options.search || '').trim().toLowerCase();
    if (search) {
      result.candidates = tree
        .filter(n =>
          `${n.name || ''} ${n.url || ''} ${n.method || ''}`.toLowerCase().includes(search)
        )
        .slice(0, 50)
        .map(toTreeNode);
    } else if (options.includeTree) {
      result.tree = tree.map(toTreeNode);
    } else if (!matched) {
      // 目标无法定位时给出候选，便于用 targetId 再调一次
      result.candidates = tree
        .filter(n => isApi(n) || n.target_type === 'folder')
        .slice(0, 40)
        .map(toTreeNode);
      result.candidatesTruncated = tree.length > 40;
    }
    return result;
  } finally {
    await browser.close();
  }
}

function isApi(node) {
  return node.target_type !== 'folder';
}

/** 目录树节点的精简形态（只保留定位所需字段） */
function toTreeNode(node) {
  return {
    targetId: node.target_id,
    name: node.name,
    type: node.target_type,
    method: node.method || '',
    url: node.url || '',
    parentId: node.parent_id || '',
  };
}

/** 取文档信息与完整目录树 */
async function fetchTree(page, issueId, token) {
  const res = await page.evaluate(
    async ({ issue_id, token }) => {
      const resp = await fetch(`/doc/preview?issue_id=${encodeURIComponent(issue_id)}`, {
        headers: token ? { Authorization: token } : {},
        credentials: 'include',
      });
      return { status: resp.status, json: await resp.json().catch(() => null) };
    },
    { issue_id: issueId, token }
  );
  const json = res.json;
  if (!json || json.code !== 0) {
    throw new Error(`读取文档失败：${json?.msg || `HTTP ${res.status}`}`);
  }
  return { doc: json.data || {}, tree: Array.isArray(json.data?.list) ? json.data.list : [] };
}

/** 取单个接口的完整定义 */
async function fetchDetail(page, issueId, targetId, token) {
  const res = await page.evaluate(
    async ({ issue_id, target_ids, token }) => {
      const resp = await fetch('/doc/details', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: token } : {}),
        },
        body: JSON.stringify({ issue_id, target_ids }),
        credentials: 'include',
      });
      return { status: resp.status, json: await resp.json().catch(() => null) };
    },
    { issue_id: issueId, target_ids: [targetId], token }
  );
  const json = res.json;
  if (!json || json.code !== 0) {
    throw new Error(`读取接口详情失败：${json?.msg || `HTTP ${res.status}`}`);
  }
  return json.data?.list?.[0] || null;
}

// ---------- 规范化 ----------

function normalizeDetail(node, includeResponseSchema) {
  const request = node.request || {};
  const pathParams = (request.restful?.parameter || request.path?.parameter || []).map(toParam);

  return {
    title: node.name || '',
    method: String(node.method || '').toUpperCase(),
    url: node.url || '',
    protocol: node.protocol || '',
    description: stripHtml(node.description || ''),
    tags: node.tags || [],
    headers: (request.header?.parameter || []).map(toParam),
    query: (request.query?.parameter || []).map(toParam),
    path: pathParams,
    cookies: (request.cookie?.parameter || []).map(toParam),
    requestBody: normalizeBody(request.body),
    responses: normalizeResponses(node.response, includeResponseSchema),
  };
}

function toParam(item = {}) {
  return {
    name: item.key || '',
    value: item.value ?? '',
    required: item.not_null === 1 || item.not_null === true,
    type: item.field_type || item.schema?.type || 'string',
    description: item.description || '',
  };
}

function normalizeBody(body) {
  if (!body) return null;
  const params = (body.parameter || []).map(toParam);
  const raw = typeof body.raw === 'string' ? body.raw : '';
  const mode = body.mode || 'none';
  if (mode === 'none' && !params.length && !raw) return null;
  return {
    mode,
    params,
    example: raw,
    schema: body.raw_schema || (raw ? guessSchema(raw) : undefined),
  };
}

function normalizeResponses(response, includeResponseSchema) {
  if (!response) return [];
  const examples = Array.isArray(response.example) ? response.example : [];
  return examples.map((ex, i) => {
    const raw = typeof ex.raw === 'string' ? ex.raw : JSON.stringify(ex.raw ?? '');
    return {
      status: ex.status ?? ex.code ?? 200,
      name: ex.name || ex.description || `响应示例 ${i + 1}`,
      example: raw,
      fields: includeResponseSchema ? guessFields(raw) : [],
    };
  });
}

function guessSchema(raw) {
  try {
    return inferSchema(JSON.parse(raw));
  } catch {
    return { type: 'string' };
  }
}

function guessFields(raw) {
  try {
    return flatten(JSON.parse(raw));
  } catch {
    return [];
  }
}

function inferSchema(value) {
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) {
    return { type: 'array', items: value.length ? inferSchema(value[0]) : { type: 'any' } };
  }
  if (typeof value === 'object') {
    const properties = {};
    for (const [k, v] of Object.entries(value)) properties[k] = inferSchema(v);
    return { type: 'object', properties };
  }
  return { type: typeof value };
}

function flatten(obj, prefix = '') {
  const fields = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      fields.push(...flatten(v, path));
    } else {
      fields.push({
        name: path,
        type: Array.isArray(v) ? 'array' : typeof v,
        example: JSON.stringify(v)?.slice(0, 120),
      });
    }
  }
  return fields;
}

function stripHtml(text) {
  return String(text)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}
