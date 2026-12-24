// Checks the live path (routerModel + runtime) against a local fake
// OpenAI-compatible router. No real provider or key is used.
import http from 'node:http';
import { chromium } from '/Users/ronit/Documents/Hackathons/syntax-hacks/app/node_modules/playwright/index.mjs';
const exe = process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const site = process.argv[2] || 'http://127.0.0.1:8742/';
let calls = 0, sawKey = '';
const srv = http.createServer((req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type, authorization');
  if (req.method === 'OPTIONS') return res.end();
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    calls++; sawKey = req.headers.authorization || '';
    const { messages, tools = [] } = JSON.parse(body);
    const names = tools.map((t) => t.function.name);
    const last = messages[messages.length - 1];
    const done = messages.filter((m) => m.role === 'tool').map((m) => messages.find((a) => a.tool_calls && a.tool_calls.some((c) => c.id === m.tool_call_id)).tool_calls.find((c) => c.id === m.tool_call_id).function.name);
    const call = (name, args) => ({ choices: [{ message: { content: null, tool_calls: [{ id: 'c' + calls, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] });
    let out;
    if (names.includes('clause_finder')) {
      const next = ['clause_finder', 'rules_checker', 'plain_explainer', 'landlord_reader'].find((n) => !done.includes(n));
      out = next ? call(next, { request: 'Read clause 6.' }) : { choices: [{ message: { content: 'Ask about clause 6 before signing.' } }] };
    } else if (!done.includes('website_get_lease')) out = call('website_get_lease', {});
    else if (names.includes('website_lookup_rule') && !done.includes('website_lookup_rule')) out = call('website_lookup_rule', { topic: 'entry' });
    else out = { choices: [{ message: { content: JSON.stringify({ findings: [{ clause: 6, verdict: 'conflict', text: 'Fake router answer for clause 6.', rule: 'entry' }] }) } }] };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out));
  });
}).listen(8743, '127.0.0.1');
const b = await chromium.launch({ executablePath: exe });
const p = await b.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(site, { waitUntil: 'networkidle' });
await p.click('#desk .go [data-open-settings]');
await p.fill('#set-url', 'http://127.0.0.1:8743/v1');
await p.fill('#set-model', 'fake-model');
await p.fill('#set-key', 'not-a-real-key');
await p.click('#set-save');
await p.click('#run-live');
await p.waitForFunction(() => /Done|Stopped/.test(document.querySelector('#desk-status').textContent), null, { timeout: 30000 });
console.log('status:', await p.textContent('#desk-status'));
console.log('summary:', await p.textContent('#summary'));
console.log('rows:', await p.locator('.row').count(), 'router calls:', calls, 'auth header sent:', sawKey === 'Bearer not-a-real-key');
console.log('errors:', errors);
await b.close(); srv.close();
