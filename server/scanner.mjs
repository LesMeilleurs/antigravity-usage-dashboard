import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const VALID_RANGES = new Set(['5h', 'today', '7d', '30d', 'all']);

export function normalizeRange(range) {
  if (typeof range === 'string' && VALID_RANGES.has(range)) {
    return range;
  }
  return '7d';
}

function getCutoffMs(range, nowMs) {
  switch (range) {
    case '5h':
      return nowMs - 5 * 60 * 60 * 1000;
    case 'today': {
      const d = new Date(nowMs);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    case '7d':
      return nowMs - 7 * 24 * 60 * 60 * 1000;
    case '30d':
      return nowMs - 30 * 24 * 60 * 60 * 1000;
    case 'all':
    default:
      return 0;
  }
}

function extractUserTitle(content) {
  if (typeof content !== 'string' || !content) return '';
  const match = content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
  const raw = (match ? match[1] : content).replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  return raw.length > 60 ? `${raw.slice(0, 60)}...` : raw;
}

function formatLocalDate(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatLocalHour(ms) {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  return `${m}-${day} ${h}:00`;
}

export async function collectUsageStats(rawRange = '7d') {
  const range = normalizeRange(rawRange);
  const nowMs = Date.now();
  const cutoffMs = getCutoffMs(range, nowMs);
  const useHourly = range === '5h' || range === 'today';

  const brainDir =
    process.env.ANTIGRAVITY_BRAIN_DIR ||
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain');

  const summary = {
    totalInputTokens: 0,
    totalCacheReadTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    cacheHitRate: 0,
    conversations: 0,
    userTurns: 0,
    modelCalls: 0,
    toolCalls: 0,
  };

  const modelMap = new Map();
  const toolMap = new Map();
  const bucketMap = new Map();
  const conversations = [];

  let entries = [];
  try {
    entries = await fs.readdir(brainDir, { withFileTypes: true });
  } catch {
    return {
      range,
      generatedAt: new Date(nowMs).toISOString(),
      brainDir,
      summary,
      timeline: [],
      byModel: [],
      byTool: [],
      recentConversations: [],
    };
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const convId = entry.name;
    const transcriptPath = path.join(
      brainDir,
      convId,
      '.system_generated',
      'logs',
      'transcript.jsonl',
    );

    let text;
    try {
      text = await fs.readFile(transcriptPath, 'utf8');
    } catch {
      continue;
    }

    let firstTitle = '';
    let hasActivityInRange = false;
    let convLastActive = 0;
    let convTurns = 0;
    let convModelCalls = 0;
    let convToolCalls = 0;
    let convInput = 0;
    let convCache = 0;
    let convOutput = 0;
    const convModels = new Set();

    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      if (!line || line[0] !== '{') continue;
      let step;
      try {
        step = JSON.parse(line);
      } catch {
        continue;
      }

      if (step.type === 'USER_INPUT' && !firstTitle) {
        firstTitle = extractUserTitle(step.content);
      }

      const ts = step.created_at ? Date.parse(step.created_at) : NaN;
      if (Number.isNaN(ts) || ts < cutoffMs) continue;

      if (step.type === 'USER_INPUT') {
        hasActivityInRange = true;
        convTurns += 1;
        summary.userTurns += 1;
        if (ts > convLastActive) convLastActive = ts;
      } else if (step.type === 'PLANNER_RESPONSE') {
        hasActivityInRange = true;
        convModelCalls += 1;
        summary.modelCalls += 1;
        if (ts > convLastActive) convLastActive = ts;

        const inputTokens = Number(step.input_tokens) || 0;
        const cacheReadTokens = Number(step.cache_read_tokens) || 0;
        const outputTokens = Number(step.output_tokens) || 0;
        const stepTotal = inputTokens + cacheReadTokens + outputTokens;

        summary.totalInputTokens += inputTokens;
        summary.totalCacheReadTokens += cacheReadTokens;
        summary.totalOutputTokens += outputTokens;
        summary.totalTokens += stepTotal;

        convInput += inputTokens;
        convCache += cacheReadTokens;
        convOutput += outputTokens;

        const modelName = typeof step.model === 'string' && step.model ? step.model : 'unknown';
        convModels.add(modelName);

        let m = modelMap.get(modelName);
        if (!m) {
          m = {
            model: modelName,
            calls: 0,
            inputTokens: 0,
            cacheReadTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
          };
          modelMap.set(modelName, m);
        }
        m.calls += 1;
        m.inputTokens += inputTokens;
        m.cacheReadTokens += cacheReadTokens;
        m.outputTokens += outputTokens;
        m.totalTokens += stepTotal;

        const bucketKey = useHourly ? formatLocalHour(ts) : formatLocalDate(ts);
        let b = bucketMap.get(bucketKey);
        if (!b) {
          b = {
            label: bucketKey,
            inputTokens: 0,
            cacheReadTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            calls: 0,
          };
          bucketMap.set(bucketKey, b);
        }
        b.inputTokens += inputTokens;
        b.cacheReadTokens += cacheReadTokens;
        b.outputTokens += outputTokens;
        b.totalTokens += stepTotal;
        b.calls += 1;

        if (Array.isArray(step.tool_calls)) {
          for (const tc of step.tool_calls) {
            const toolName = tc && typeof tc.name === 'string' ? tc.name : 'unknown';
            convToolCalls += 1;
            summary.toolCalls += 1;
            toolMap.set(toolName, (toolMap.get(toolName) || 0) + 1);
          }
        }
      }
    }

    if (hasActivityInRange) {
      summary.conversations += 1;
      conversations.push({
        id: convId,
        title: firstTitle || `会话 ${convId.slice(0, 8)}`,
        lastActive: new Date(convLastActive).toISOString(),
        lastActiveMs: convLastActive,
        models: Array.from(convModels),
        turns: convTurns,
        modelCalls: convModelCalls,
        toolCalls: convToolCalls,
        inputTokens: convInput,
        cacheReadTokens: convCache,
        outputTokens: convOutput,
        totalTokens: convInput + convCache + convOutput,
      });
    }
  }

  const totalPromptTokens = summary.totalInputTokens + summary.totalCacheReadTokens;
  summary.cacheHitRate =
    totalPromptTokens > 0
      ? Number(((summary.totalCacheReadTokens / totalPromptTokens) * 100).toFixed(1))
      : 0;

  const timeline = Array.from(bucketMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label),
  );
  const byModel = Array.from(modelMap.values()).sort(
    (a, b) => b.totalTokens - a.totalTokens,
  );
  const byTool = Array.from(toolMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  const recentConversations = conversations
    .sort((a, b) => b.lastActiveMs - a.lastActiveMs)
    .slice(0, 15)
    .map(({ lastActiveMs, ...rest }) => rest);

  return {
    range,
    generatedAt: new Date(nowMs).toISOString(),
    brainDir,
    summary,
    timeline,
    byModel,
    byTool,
    recentConversations,
  };
}

export function formatSummaryText(stats) {
  const s = stats.summary;
  const fmt = (n) => n.toLocaleString('en-US');
  const lines = [
    `# Antigravity 本地用量统计 (${stats.range})`,
    `- 总 Token: ${fmt(s.totalTokens)} (输入 ${fmt(s.totalInputTokens)} / 缓存读取 ${fmt(s.totalCacheReadTokens)} / 输出 ${fmt(s.totalOutputTokens)})`,
    `- 缓存命中率: ${s.cacheHitRate}%`,
    `- 活跃会话: ${s.conversations} | 用户轮次: ${s.userTurns} | 模型调用: ${s.modelCalls} | 工具调用: ${s.toolCalls}`,
  ];
  if (stats.byModel.length > 0) {
    lines.push('', '## 按模型分布');
    for (const m of stats.byModel) {
      lines.push(`- ${m.model}: ${fmt(m.totalTokens)} tokens (${m.calls} 次调用)`);
    }
  }
  return lines.join('\n');
}
