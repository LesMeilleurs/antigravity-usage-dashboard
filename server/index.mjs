import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { collectUsageStats, formatSummaryText } from './scanner.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const DEFAULT_HTML_PATH = path.join(PLUGIN_ROOT, 'dist', 'app.html');
const APP_URI = 'ui://usage-dashboard/app.html';

const server = new McpServer({
  name: 'usage-dashboard',
  version: '1.0.0',
});

server.registerResource(
  'usage-dashboard-app',
  APP_URI,
  {
    title: '用量统计面板',
    description: 'Antigravity 本地 Token 与会话用量统计仪表盘',
    mimeType: 'text/html;profile=mcp-app',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const htmlPath = process.env.USAGE_DASHBOARD_HTML || DEFAULT_HTML_PATH;
    const html = await fs.readFile(htmlPath, 'utf8');
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  },
);

const rangeSchema = z
  .enum(['5h', 'today', '7d', '30d', 'all'])
  .optional()
  .describe('统计时间范围：5h（近5小时）、today（今日）、7d（近7天）、30d（近30天）、all（全部）');

server.registerTool(
  'open_usage_dashboard',
  {
    title: '用量统计',
    description: '打开 Antigravity 本地用量统计仪表盘，查看 Token 消耗、缓存命中率、模型分布与工具调用统计。',
    inputSchema: {
      range: rangeSchema,
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'global', title: '用量统计' },
          { type: 'aux_pane', title: '用量统计' },
        ],
      },
    },
  },
  async ({ range } = {}) => {
    const stats = await collectUsageStats(range || '7d');
    return {
      content: [
        {
          type: 'text',
          text: formatSummaryText(stats),
        },
      ],
      structuredContent: stats,
    };
  },
);

server.registerTool(
  'refresh_usage_stats',
  {
    title: '刷新用量统计',
    description: '供用量统计面板内部调用，按指定时间范围重新扫描本地对话日志并返回最新统计数据。',
    inputSchema: {
      range: rangeSchema,
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ range } = {}) => {
    const stats = await collectUsageStats(range || '7d');
    return {
      content: [
        {
          type: 'text',
          text: formatSummaryText(stats),
        },
      ],
      structuredContent: stats,
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[usage-dashboard] Fatal error:', err);
  process.exit(1);
});
