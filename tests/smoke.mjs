import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectUsageStats } from '../server/scanner.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

async function testScanner() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-usage-test-'));
  try {
    const convLogDir = path.join(tmpDir, 'conv-001', '.system_generated', 'logs');
    await fs.mkdir(convLogDir, { recursive: true });
    const nowIso = new Date().toISOString();
    const lines = [
      JSON.stringify({
        step_index: 0,
        type: 'USER_INPUT',
        created_at: nowIso,
        content: '<USER_REQUEST>\n测试用量统计\n</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        created_at: nowIso,
        model: 'gemini-4-neon-medium',
        input_tokens: 1000,
        cache_read_tokens: 3000,
        output_tokens: 200,
        tool_calls: [{ name: 'read_file' }, { name: 'run_command' }],
      }),
    ];
    await fs.writeFile(path.join(convLogDir, 'transcript.jsonl'), lines.join('\n'), 'utf8');

    const prev = process.env.ANTIGRAVITY_BRAIN_DIR;
    process.env.ANTIGRAVITY_BRAIN_DIR = tmpDir;
    try {
      const stats = await collectUsageStats('today');
      assert.equal(stats.summary.totalInputTokens, 1000);
      assert.equal(stats.summary.totalCacheReadTokens, 3000);
      assert.equal(stats.summary.totalOutputTokens, 200);
      assert.equal(stats.summary.totalTokens, 4200);
      assert.equal(stats.summary.cacheHitRate, 75);
      assert.equal(stats.summary.conversations, 1);
      assert.equal(stats.summary.userTurns, 1);
      assert.equal(stats.summary.modelCalls, 1);
      assert.equal(stats.summary.toolCalls, 2);
      assert.equal(stats.byModel[0].model, 'gemini-4-neon-medium');
      assert.equal(stats.recentConversations[0].title, '测试用量统计');
    } finally {
      if (prev === undefined) delete process.env.ANTIGRAVITY_BRAIN_DIR;
      else process.env.ANTIGRAVITY_BRAIN_DIR = prev;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
  console.log('✓ scanner unit test passed');
}

async function testMcpServer() {
  const child = spawn('node', [path.join(ROOT, 'server', 'index.mjs')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buf = '';
  const pending = new Map();
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });

  let nextId = 1;
  const rpc = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => reject(new Error(`Timeout on ${method}`)), 8000);
      pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });

  try {
    const init = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'smoke-test', version: '1.0.0' },
    });
    assert.equal(init.result.serverInfo.name, 'usage-dashboard');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }) + '\n');

    const tools = await rpc('tools/list');
    const openTool = tools.result.tools.find((t) => t.name === 'open_usage_dashboard');
    assert.ok(openTool, 'open_usage_dashboard tool missing');
    assert.equal(openTool._meta.ui.resourceUri, 'ui://usage-dashboard/app.html');

    const res = await rpc('resources/read', { uri: 'ui://usage-dashboard/app.html' });
    assert.equal(res.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(res.result.contents[0].text.length > 1000, 'HTML bundle unexpectedly small');

    const call = await rpc('tools/call', { name: 'open_usage_dashboard', arguments: {} });
    assert.ok(call.result.structuredContent.summary, 'structuredContent.summary missing');
    console.log('✓ MCP stdio server smoke test passed');
  } finally {
    child.kill();
  }
}

await testScanner();
await testMcpServer();
