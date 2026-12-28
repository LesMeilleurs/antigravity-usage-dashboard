import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');

const result = await esbuild.build({
  entryPoints: [path.join(__dirname, 'src', 'main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  target: ['es2020'],
});

const bundledJs = result.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Antigravity 用量统计</title>
  <style>
    :root {
      color-scheme: light dark;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f2328);
      font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      font-size: 13px;
      line-height: 1.5;
    }
    .container {
      max-width: 1120px;
      margin: 0 auto;
      padding: 20px 24px 32px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 650;
    }
    h2 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .subtitle {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--color-text-secondary, #656d76);
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .range-group {
      display: inline-flex;
      background: var(--color-background-secondary, #f3f4f6);
      border: 1px solid var(--color-border-primary, #d0d7de);
      border-radius: 8px;
      padding: 2px;
      gap: 2px;
    }
    .range-btn {
      border: none;
      background: transparent;
      color: var(--color-text-secondary, #57606a);
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
      transition: background 0.15s, color 0.15s;
    }
    .range-btn:hover:not(:disabled) {
      color: var(--color-text-primary, #1f2328);
    }
    .range-btn.active {
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f2328);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }
    .refresh-btn {
      border: 1px solid var(--color-border-primary, #d0d7de);
      background: var(--color-background-secondary, #f6f8fa);
      color: var(--color-text-primary, #1f2328);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .refresh-btn:hover:not(:disabled) {
      background: var(--color-background-tertiary, #eaeef2);
    }
    button:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .banner-error {
      padding: 10px 14px;
      border-radius: 8px;
      background: var(--color-background-danger, #ffebe9);
      color: var(--color-text-danger, #cf222e);
      border: 1px solid var(--color-border-danger, #ff8182);
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
    }
    .kpi-card {
      background: var(--color-background-secondary, #f6f8fa);
      border: 1px solid var(--color-border-primary, #d0d7de);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .kpi-label {
      font-size: 12px;
      color: var(--color-text-secondary, #656d76);
    }
    .kpi-value {
      font-size: 24px;
      font-weight: 700;
      margin: 4px 0;
      letter-spacing: -0.02em;
    }
    .kpi-unit {
      font-size: 13px;
      font-weight: 500;
      color: var(--color-text-secondary, #656d76);
    }
    .kpi-sub {
      font-size: 11.5px;
      color: var(--color-text-tertiary, #6e7781);
    }
    .card {
      background: var(--color-background-secondary, #f6f8fa);
      border: 1px solid var(--color-border-primary, #d0d7de);
      border-radius: 10px;
      padding: 16px;
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }
    .two-col {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
      gap: 16px;
    }
    .timeline-chart {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      height: 170px;
      padding: 8px 4px 0;
      overflow-x: auto;
    }
    .bar-col {
      flex: 1 0 36px;
      max-width: 64px;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      gap: 4px;
    }
    .bar-val {
      font-size: 10.5px;
      color: var(--color-text-secondary, #656d76);
      white-space: nowrap;
    }
    .bar-track {
      width: 100%;
      flex: 1;
      display: flex;
      align-items: flex-end;
      justify-content: center;
    }
    .bar-stack {
      width: 66%;
      min-width: 14px;
      border-radius: 4px 4px 2px 2px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }
    .seg-in { background: #3b82f6; }
    .seg-cache { background: #10b981; }
    .seg-out { background: #f59e0b; }
    .bar-label {
      font-size: 10.5px;
      color: var(--color-text-tertiary, #6e7781);
      white-space: nowrap;
    }
    .legend {
      display: flex;
      gap: 16px;
      margin-top: 10px;
      font-size: 11.5px;
      color: var(--color-text-secondary, #656d76);
    }
    .legend .dot {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 2px;
      margin-right: 5px;
      vertical-align: middle;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      padding: 8px 10px;
      text-align: left;
      border-bottom: 1px solid var(--color-border-secondary, rgba(128, 128, 128, 0.2));
    }
    th {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--color-text-secondary, #656d76);
      white-space: nowrap;
    }
    tr:last-child td {
      border-bottom: none;
    }
    .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
    }
    .muted {
      color: var(--color-text-secondary, #656d76);
    }
    .tool-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .tool-row {
      display: grid;
      grid-template-columns: 140px 1fr 44px;
      align-items: center;
      gap: 10px;
    }
    .tool-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tool-bar-bg {
      height: 8px;
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.16));
      border-radius: 999px;
      overflow: hidden;
    }
    .tool-bar-fill {
      height: 100%;
      background: #3b82f6;
      border-radius: 999px;
    }
    .tool-count {
      text-align: right;
      font-variant-numeric: tabular-nums;
      color: var(--color-text-secondary, #656d76);
      font-size: 12px;
    }
    .conv-title {
      font-weight: 500;
      max-width: 420px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .conv-sub {
      font-size: 11px;
      color: var(--color-text-tertiary, #6e7781);
      margin-top: 2px;
    }
    .empty {
      padding: 24px 0;
      text-align: center;
      color: var(--color-text-secondary, #656d76);
      font-size: 12.5px;
    }
    .footer {
      font-size: 11.5px;
      color: var(--color-text-tertiary, #6e7781);
      text-align: center;
      padding-top: 4px;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
    }
  </style>
</head>
<body>
  <div id="app"></div>
  <script>${bundledJs}</script>
</body>
</html>
`;

const distDir = path.join(PLUGIN_ROOT, 'dist');
await fs.mkdir(distDir, { recursive: true });
await fs.writeFile(path.join(distDir, 'app.html'), html, 'utf8');
console.log(`Built dist/app.html (${Buffer.byteLength(html, 'utf8')} bytes)`);
