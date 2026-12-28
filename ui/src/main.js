import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const RANGE_OPTIONS = [
  { id: '5h', label: '近 5 小时' },
  { id: 'today', label: '今日' },
  { id: '7d', label: '近 7 天' },
  { id: '30d', label: '近 30 天' },
  { id: 'all', label: '全部' },
];

let currentStats = null;
let currentRange = '7d';
let isLoading = true;
let errorMsg = '';

const app = new App({ name: 'Usage Dashboard', version: '1.0.0' }, {});

function fmtTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

function fmtExact(n) {
  return (Number(n) || 0).toLocaleString('en-US');
}

function fmtTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

async function fetchStats(range) {
  currentRange = range;
  isLoading = true;
  errorMsg = '';
  render();
  try {
    const res = await app.callServerTool({
      name: 'refresh_usage_stats',
      arguments: { range },
    });
    if (res?.isError) {
      errorMsg = '刷新失败，请稍后重试。';
    } else if (res?.structuredContent) {
      currentStats = res.structuredContent;
      currentRange = currentStats.range || range;
    }
  } catch (err) {
    errorMsg = `读取统计失败：${err?.message || String(err)}`;
  } finally {
    isLoading = false;
    render();
  }
}

function renderTimeline(timeline) {
  if (!timeline || timeline.length === 0) {
    return '<div class="empty">当前时间范围内暂无调用记录</div>';
  }
  const maxVal = Math.max(...timeline.map((b) => b.totalTokens), 1);
  return `
    <div class="timeline-chart">
      ${timeline
        .map((b) => {
          const pct = Math.max(4, Math.round((b.totalTokens / maxVal) * 100));
          const inPct = b.totalTokens ? Math.round((b.inputTokens / b.totalTokens) * 100) : 0;
          const cachePct = b.totalTokens ? Math.round((b.cacheReadTokens / b.totalTokens) * 100) : 0;
          const outPct = Math.max(0, 100 - inPct - cachePct);
          const shortLabel = b.label.length > 5 ? b.label.slice(5) : b.label;
          return `
            <div class="bar-col" title="${escapeHtml(b.label)}&#10;总计: ${fmtExact(b.totalTokens)}&#10;输入: ${fmtExact(b.inputTokens)}&#10;缓存读取: ${fmtExact(b.cacheReadTokens)}&#10;输出: ${fmtExact(b.outputTokens)}&#10;调用次数: ${b.calls}">
              <div class="bar-val">${fmtTokens(b.totalTokens)}</div>
              <div class="bar-track">
                <div class="bar-stack" style="height:${pct}%">
                  <div class="seg seg-out" style="height:${outPct}%"></div>
                  <div class="seg seg-cache" style="height:${cachePct}%"></div>
                  <div class="seg seg-in" style="height:${inPct}%"></div>
                </div>
              </div>
              <div class="bar-label">${escapeHtml(shortLabel)}</div>
            </div>
          `;
        })
        .join('')}
    </div>
    <div class="legend">
      <span><i class="dot seg-in"></i>输入 Token</span>
      <span><i class="dot seg-cache"></i>缓存读取</span>
      <span><i class="dot seg-out"></i>输出 Token</span>
    </div>
  `;
}

function renderModels(byModel) {
  if (!byModel || byModel.length === 0) {
    return '<div class="empty">暂无模型调用记录</div>';
  }
  const totalAll = byModel.reduce((acc, m) => acc + m.totalTokens, 0) || 1;
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>模型</th>
            <th class="num">调用次数</th>
            <th class="num">输入</th>
            <th class="num">缓存读取</th>
            <th class="num">输出</th>
            <th class="num">总计 / 占比</th>
          </tr>
        </thead>
        <tbody>
          ${byModel
            .map((m) => {
              const share = ((m.totalTokens / totalAll) * 100).toFixed(1);
              return `
                <tr>
                  <td><span class="mono">${escapeHtml(m.model)}</span></td>
                  <td class="num">${fmtExact(m.calls)}</td>
                  <td class="num">${fmtTokens(m.inputTokens)}</td>
                  <td class="num">${fmtTokens(m.cacheReadTokens)}</td>
                  <td class="num">${fmtTokens(m.outputTokens)}</td>
                  <td class="num"><strong>${fmtTokens(m.totalTokens)}</strong> <span class="muted">(${share}%)</span></td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderTools(byTool) {
  if (!byTool || byTool.length === 0) {
    return '<div class="empty">暂无工具调用记录</div>';
  }
  const maxCount = Math.max(...byTool.map((t) => t.count), 1);
  return `
    <div class="tool-list">
      ${byTool
        .map((t) => {
          const pct = Math.max(4, Math.round((t.count / maxCount) * 100));
          return `
            <div class="tool-row">
              <div class="tool-name mono">${escapeHtml(t.name)}</div>
              <div class="tool-bar-bg">
                <div class="tool-bar-fill" style="width:${pct}%"></div>
              </div>
              <div class="tool-count">${fmtExact(t.count)}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderConversations(list) {
  if (!list || list.length === 0) {
    return '<div class="empty">暂无会话记录</div>';
  }
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>会话摘要</th>
            <th class="num">轮次</th>
            <th class="num">工具</th>
            <th class="num">Token 消耗</th>
            <th class="num">最近活跃</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (c) => `
            <tr>
              <td>
                <div class="conv-title">${escapeHtml(c.title)}</div>
                <div class="conv-sub mono">${escapeHtml(c.id.slice(0, 8))} · ${escapeHtml((c.models || []).join(', ') || '-')}</div>
              </td>
              <td class="num">${fmtExact(c.turns)}</td>
              <td class="num">${fmtExact(c.toolCalls)}</td>
              <td class="num" title="输入 ${fmtExact(c.inputTokens)} / 缓存 ${fmtExact(c.cacheReadTokens)} / 输出 ${fmtExact(c.outputTokens)}"><strong>${fmtTokens(c.totalTokens)}</strong></td>
              <td class="num muted">${fmtTime(c.lastActive)}</td>
            </tr>
          `,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  const s = currentStats?.summary || {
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

  root.innerHTML = `
    <div class="container">
      <header class="header">
        <div>
          <h1>Antigravity 本地用量统计</h1>
          <p class="subtitle">
            数据源：本地对话日志${currentStats?.generatedAt ? ` · 更新于 ${fmtTime(currentStats.generatedAt)}` : ''}
          </p>
        </div>
        <div class="controls">
          <div class="range-group" role="tablist">
            ${RANGE_OPTIONS.map(
              (opt) => `
              <button
                class="range-btn ${currentRange === opt.id ? 'active' : ''}"
                data-range="${opt.id}"
                ${isLoading ? 'disabled' : ''}
              >${opt.label}</button>
            `,
            ).join('')}
          </div>
          <button class="refresh-btn" id="refresh-btn" ${isLoading ? 'disabled' : ''}>
            ${isLoading ? '加载中...' : '刷新'}
          </button>
        </div>
      </header>

      ${errorMsg ? `<div class="banner-error">${escapeHtml(errorMsg)}</div>` : ''}

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">总 Token 消耗</div>
          <div class="kpi-value">${fmtTokens(s.totalTokens)}</div>
          <div class="kpi-sub">输入 ${fmtTokens(s.totalInputTokens)} · 输出 ${fmtTokens(s.totalOutputTokens)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">缓存命中率</div>
          <div class="kpi-value">${s.cacheHitRate}%</div>
          <div class="kpi-sub">缓存读取 ${fmtTokens(s.totalCacheReadTokens)} Tokens</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">对话与调用</div>
          <div class="kpi-value">${fmtExact(s.conversations)} <span class="kpi-unit">会话</span></div>
          <div class="kpi-sub">${fmtExact(s.userTurns)} 轮提问 · ${fmtExact(s.modelCalls)} 次模型响应</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">工具调用总数</div>
          <div class="kpi-value">${fmtExact(s.toolCalls)}</div>
          <div class="kpi-sub">涵盖读写、终端、搜索与 MCP 工具</div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2>Token 消耗趋势</h2>
          <span class="muted">${currentRange === '5h' || currentRange === 'today' ? '按小时统计' : '按天统计'}</span>
        </div>
        ${renderTimeline(currentStats?.timeline)}
      </section>

      <div class="two-col">
        <section class="card">
          <div class="card-header">
            <h2>按模型分布</h2>
          </div>
          ${renderModels(currentStats?.byModel)}
        </section>
        <section class="card">
          <div class="card-header">
            <h2>高频工具 Top 10</h2>
          </div>
          ${renderTools(currentStats?.byTool)}
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h2>近期活跃会话</h2>
        </div>
        ${renderConversations(currentStats?.recentConversations)}
      </section>

      <footer class="footer">
        注：本面板统计基于本机 Antigravity 对话日志（<code>~/.gemini/antigravity/brain</code>）。如需查看 Google 账号官方 5 小时 / 每周配额进度，请前往 <strong>Settings &gt; Models &amp; Usage</strong>。
      </footer>
    </div>
  `;

  root.querySelectorAll('.range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = btn.getAttribute('data-range');
      if (r && r !== currentRange) {
        fetchStats(r);
      }
    });
  });

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => fetchStats(currentRange));
  }
}

// Register handlers BEFORE connect() so no host notification is missed.
app.ontoolinput = ({ arguments: args }) => {
  if (args?.range) currentRange = args.range;
  isLoading = true;
  render();
};

app.ontoolresult = (result) => {
  isLoading = false;
  if (result?.structuredContent) {
    currentStats = result.structuredContent;
    currentRange = currentStats.range || currentRange;
    errorMsg = '';
  } else if (result?.isError) {
    errorMsg = '加载用量数据失败。';
  }
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyContext(ctx);
};

render();

app
  .connect()
  .then(() => {
    applyContext(app.getHostContext());
  })
  .catch((err) => {
    isLoading = false;
    errorMsg = `MCP App 连接失败：${err?.message || String(err)}`;
    render();
  });
