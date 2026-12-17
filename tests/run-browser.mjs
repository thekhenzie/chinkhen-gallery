// Runs tests/browser/*.html in headless Chrome (real time, via the DevTools protocol) and
// prints each page's <pre id="result"> once it no longer says RUNNING.
import { spawn } from 'node:child_process';
import { readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8091, DEBUG_PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['node_modules/http-server/bin/http-server', '-p', String(PORT), '-c-1', '-s'], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'gallery-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${DEBUG_PORT}`, 'about:blank'], { stdio: 'ignore' });

async function cdpTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('Chrome did not start');
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  return new Promise((resolve) => { ws.onopen = () => resolve({ send, close: () => ws.close() }); });
}

let failed = 0;
try {
  await sleep(800);
  const cdp = await connect(await cdpTarget());
  for (const page of readdirSync('tests/browser').filter((f) => f.endsWith('.html'))) {
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/tests/browser/${page}` });
    let text = 'RUNNING';
    for (let i = 0; i < 120 && /^RUNNING/.test(text); i++) {
      await sleep(500);
      const r = await cdp.send('Runtime.evaluate', { expression: "document.getElementById('result')?.textContent || 'RUNNING'", returnByValue: true });
      text = r?.result?.value || 'RUNNING';
    }
    console.log(`# ${page}\n${text}\n`);
    if (!/RESULT \d+ passed, 0 failed/.test(text)) failed++;
  }
  cdp.close();
} finally {
  chrome.kill(); server.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold files */ }
}
process.exit(failed ? 1 : 0);
