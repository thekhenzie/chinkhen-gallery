// Screenshot a page at phone size in headless Chrome.
// node tools/screenshot.mjs <url> <out.png> [--full] [--width=390] [--height=844] [--wait=3000] [--eval="js to run before shot"]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, out, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true]; }));
const W = Number(opt.width || 390), H = Number(opt.height || 844), DEBUG_PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shot-'))}`,
  `--remote-debugging-port=${DEBUG_PORT}`, 'about:blank'], { stdio: 'ignore' });

let ws;
try {
  let target;
  for (let i = 0; i < 40 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!target) await sleep(250);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });

  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Runtime.enable');
  await send('Page.navigate', { url });
  await sleep(Number(opt.wait || 3000));
  if (opt.files) {
    const docRoot = await send('DOM.getDocument');
    const q = await send('DOM.querySelector', { nodeId: docRoot.result.root.nodeId, selector: opt.selector || '#files' });
    await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: String(opt.files).split(',') });
    await sleep(1500);
  }
  if (opt.eval) {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${opt.eval} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) console.error('eval error:', r.result.exceptionDetails.exception?.description);
    else if (r.result?.result?.value !== undefined) console.log('eval:', JSON.stringify(r.result.result.value));
    await sleep(Number(opt.after || 1200));
  }
  const logs = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
  let clip;
  if (opt.full) {
    const m = await send('Page.getLayoutMetrics');
    const height = Math.min(m.result.cssContentSize.height, 6000);
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: Math.ceil(height), deviceScaleFactor: 2, mobile: true });
    await sleep(800);
  }
  const shot = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out, logs.result?.result?.value);
} finally {
  ws?.close(); chrome.kill();
}
