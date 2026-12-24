import { loadNetwork, Runtime, routerModel, scriptedModel } from './runtime.js';
import { makeActions } from './site-actions.js';
import { readLease, splitClauses, topicOf, check, explain, landlordSide } from './engine.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const READERS = {
  clause_finder: { label: 'Clause finder', short: 'Finder' },
  rules_checker: { label: 'Rules checker', short: 'Law' },
  plain_explainer: { label: 'Plain-English explainer', short: 'Plain' },
  landlord_reader: { label: "Landlord's reader", short: 'Landlord' },
};
const VERDICT = { conflict: 'May conflict with the law', check: 'Ask about this', ok: 'Looks in line', 'no-rule': 'No rule in library' };

const state = { rules: null, net: null, sample: '', run: null, keys: {}, signed: [] };

// ---------- settings (bring your own key) ----------
const SKEY = 'second-reading.model';
function loadSettings() {
  try { return JSON.parse(sessionStorage.getItem(SKEY) || localStorage.getItem(SKEY) || 'null'); } catch { return null; }
}
function saveSettings(s, remember) {
  sessionStorage.setItem(SKEY, JSON.stringify(s));
  if (remember) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY);
}
function clearSettings() { sessionStorage.removeItem(SKEY); localStorage.removeItem(SKEY); }

function renderMode() {
  const s = loadSettings();
  $('#mode-line').innerHTML = s && s.apiKey
    ? `Live run: <b>${esc(s.model)}</b> at ${esc(new URL(s.baseUrl).host)}, called from this browser with your key.`
    : 'Sample run: a scripted stand-in follows the same agent network, with no model and no network calls. Add a model key for a real reading.';
  $('#run-live').hidden = !(s && s.apiKey);
}

// ---------- signing ----------
async function keyFor(agent) {
  if (!state.keys[agent]) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    state.keys[agent] = pair;
  }
  return state.keys[agent];
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function sign(agent, content) {
  const k = await keyFor(agent);
  const data = new TextEncoder().encode(`${agent}\n${content}`);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, data);
  const rec = { agent, content, sig, at: new Date().toISOString() };
  state.signed.push(rec);
  return rec;
}
async function verifyAll() {
  let ok = 0;
  for (const r of state.signed) {
    const data = new TextEncoder().encode(`${r.agent}\n${r.content}`);
    if (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, state.keys[r.agent].publicKey, r.sig, data)) ok++;
  }
  return { ok, total: state.signed.length };
}

// ---------- hero instrument ----------
function heroInstrument() {
  const picks = [2, 5, 6, 8];
  const all = splitClauses(state.sample);
  const sheet = $('#sheet-clauses');
  sheet.innerHTML = all.filter((c) => picks.includes(c.id)).map((c) =>
    `<li><button type="button" class="clause" data-id="${c.id}" aria-pressed="false"><span class="num">${c.id}</span><span class="ctext">${esc(c.text)}</span></button></li>`).join('');
  const show = (id) => {
    const c = all.find((x) => x.id === id), topic = topicOf(c), law = check(c, topic, state.sample);
    sheet.querySelectorAll('.clause').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === id)));
    const rule = state.rules.rules.find((r) => r.id === law.rule);
    $('#read-you').innerHTML = `<p class="who">Your reading</p><p class="say">${esc(explain(c, topic).text)}</p>`;
    $('#read-them').innerHTML = `<p class="who">Their reading</p><p class="say">${esc(landlordSide(c, topic).text)}</p>`;
    $('#read-law').innerHTML = `<span class="v v-${law.verdict}">${VERDICT[law.verdict]}</span> ${rule ? `<a href="${rule.url}" target="_blank" rel="noopener">${esc(rule.section)}</a>` : ''}`;
    const btn = sheet.querySelector(`.clause[data-id="${id}"]`);
    btn.parentElement.after($('#read-law'));
    const top = btn.getBoundingClientRect().top - sheet.closest('.table').getBoundingClientRect().top;
    document.documentElement.style.setProperty('--focus-top', `${Math.max(0, top)}px`);
  };
  sheet.addEventListener('click', (e) => { const b = e.target.closest('.clause'); if (b) show(Number(b.dataset.id)); });
  sheet.addEventListener('pointerover', (e) => { const b = e.target.closest('.clause'); if (b && matchMedia('(hover:hover)').matches) show(Number(b.dataset.id)); });
  show(6);
}

// ---------- desk: running the network ----------
function demoScripts(getLease) {
  const findings = () => readLease(getLease()).filter((r) => r.topic !== 'other');
  const fmt = (key) => () => JSON.stringify({ findings: findings().map((r) => key === 'finder'
    ? { clause: r.clause.id, verdict: 'check', text: `Topic: ${r.topic.replace('_', ' ')}.`, rule: r.topic }
    : { clause: r.clause.id, ...r[key] }) });
  return {
    second_reading: {
      calls: () => [
        ['website_get_lease', {}],
        ['clause_finder', { request: 'List every clause that sets money, notice, access, repairs or rights.' }],
        ['rules_checker', { request: 'Check each clause the finder tagged against the rule library.' }],
        ['plain_explainer', { request: 'Explain each tagged clause in plain English.' }],
        ['landlord_reader', { request: "Give the landlord's reading of each tagged clause." }],
      ],
      answer: () => {
        const f = findings(), c = f.filter((r) => r.rules.verdict === 'conflict').map((r) => r.clause.id);
        const a = f.filter((r) => r.rules.verdict === 'check').map((r) => r.clause.id);
        return `Ask about ${c.length ? `clauses ${c.join(', ')} first: they may conflict with the quoted law` : 'nothing urgent'}${a.length ? `; then clauses ${a.join(', ')}` : ''}. Sample run: scripted output, not legal advice.`;
      },
    },
    clause_finder: { calls: () => [['website_get_lease', {}]], answer: fmt('finder') },
    rules_checker: {
      calls: () => [['website_get_lease', {}], ...[...new Set(findings().map((r) => r.topic))].filter((t) => state.rules.rules.some((x) => x.id === t)).map((t) => ['website_lookup_rule', { topic: t }])],
      answer: fmt('rules'),
    },
    plain_explainer: { calls: () => [['website_get_lease', {}]], answer: fmt('plain') },
    landlord_reader: { calls: () => [['website_get_lease', {}]], answer: fmt('landlord') },
  };
}

function parseFindings(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  try { const j = JSON.parse(m ? m[0] : text); return Array.isArray(j.findings) ? j.findings : null; } catch { return null; }
}

async function runReading(live) {
  const lease = $('#lease').value.trim();
  if (lease.length < 40) { $('#desk-status').textContent = 'Paste a lease first, or use the sample.'; $('#lease').focus(); return; }
  state.signed = []; state.keys = {};
  const byAgent = {};
  const trace = $('#trace');
  trace.innerHTML = '';
  $('#results').innerHTML = '';
  $('#summary').textContent = '';
  $('#desk').classList.add('running');
  $('#desk-status').textContent = live ? 'Reading with your model…' : 'Sample run in progress…';
  const s = loadSettings();
  const model = live ? routerModel(s) : scriptedModel(demoScripts(() => $('#lease').value));
  const rt = new Runtime({
    network: state.net.network,
    frontMan: state.net.entry.front_man,
    actions: makeActions({ getLease: () => $('#lease').value, rules: state.rules }),
    model,
    confirm: async ({ action, destination }) => window.confirm(`Allow ${action} on ${destination}?`),
    onEvent: async (e) => {
      const li = document.createElement('li');
      li.style.setProperty('--d', e.depth || 0);
      if (e.type === 'agent-start') li.innerHTML = `<b>${esc(e.agent)}</b> started`;
      else if (e.type === 'action') li.innerHTML = `${esc(e.agent)} → <code>${esc(e.action)}</code>${e.args && e.args.topic ? ` (${esc(e.args.topic)})` : ''}`;
      else if (e.type === 'agent-end') {
        li.innerHTML = `<b>${esc(e.agent)}</b> answered`;
        if (READERS[e.agent]) {
          const rec = await sign(e.agent, e.content);
          byAgent[e.agent] = { findings: parseFindings(e.content), raw: e.content, sig: hex(rec.sig).slice(0, 16) };
          li.innerHTML += ` · signed <code>${hex(rec.sig).slice(0, 12)}…</code>`;
        }
      }
      trace.append(li);
    },
  });
  const ctl = new AbortController();
  state.run = ctl;
  try {
    const summary = await rt.run('Read the lease on this page and give me both readings of every clause that matters.', ctl.signal);
    await new Promise((r) => setTimeout(r, 0));
    renderResults(byAgent, live);
    $('#summary').textContent = summary;
    $('#desk-status').textContent = live ? 'Done. Findings below are signed by each reader in this browser.' : 'Done. This is sample output from a scripted stand-in.';
    $('#verify').disabled = false; $('#print').disabled = false; $('#download').disabled = false;
    state.last = { byAgent, summary, live, at: new Date().toISOString() };
  } catch (err) {
    $('#desk-status').textContent = `Stopped: ${err.message}`;
  } finally {
    $('#desk').classList.remove('running');
    state.run = null;
  }
}

function renderResults(byAgent, live) {
  const clauses = splitClauses($('#lease').value);
  const by = (agent, id) => ((byAgent[agent] && byAgent[agent].findings) || []).find((f) => Number(f.clause) === id);
  const rows = clauses.map((c) => {
    const law = by('rules_checker', c.id);
    const tagged = by('clause_finder', c.id) || law;
    if (!tagged) return '';
    const rule = law && state.rules.rules.find((r) => r.id === law.rule);
    const line = (agent) => {
      const f = by(agent, c.id); if (!f) return '';
      return `<div class="line l-${agent}"><span class="by">${READERS[agent].short}</span><p>${esc(f.text)}</p><span class="sig" title="ECDSA P-256 signature made in this browser">${byAgent[agent].sig}</span></div>`;
    };
    const v = (law && law.verdict) || 'check';
    return `<article class="row r-${v}"><header><span class="num">${c.id}</span><span class="v v-${v}">${VERDICT[v] || v}</span>${rule ? `<a class="cite" href="${rule.url}" target="_blank" rel="noopener">${esc(rule.section)}</a>` : ''}</header>
      <blockquote>${esc(c.text)}</blockquote>${line('rules_checker')}${line('plain_explainer')}${line('landlord_reader')}${line('clause_finder')}</article>`;
  }).join('');
  const raw = Object.entries(byAgent).filter(([, v]) => !v.findings).map(([k, v]) => `<article class="row"><header><span class="v">${READERS[k].label} (unstructured answer)</span></header><p>${esc(v.raw)}</p></article>`).join('');
  $('#results').innerHTML = (live ? '' : '<p class="sample-tag">Sample output · scripted stand-in · not a model, not legal advice</p>') + (rows || '<p class="empty">No clauses with money, notice, access, repairs or rights were found.</p>') + raw;
}

// ---------- boot ----------
async function boot() {
  const [rules, sample] = await Promise.all([fetch('./rules/wa.json').then((r) => r.json()), fetch('./sample-lease.txt').then((r) => r.text())]);
  state.rules = rules; state.sample = sample;
  $('#lease').value = sample;
  heroInstrument();
  $('#sources-list').innerHTML = rules.rules.map((r) => `<li><h3>${esc(r.title)}</h3><p class="sec"><a href="${r.url}" target="_blank" rel="noopener">${esc(r.section)}</a></p><blockquote>${esc(r.quote)}</blockquote></li>`).join('');
  $('#sources-meta').textContent = `${rules.law}, published by the ${rules.publisher}. Retrieved ${rules.retrieved}. ${rules.note}`;
  try {
    state.net = await loadNetwork('./', 'second_reading');
    $('#net-status').textContent = `Network loaded and checked: ${state.net.network.tools.filter((t) => t.instructions).length} agents, ${state.net.network.tools.filter((t) => t.toolbox).length} site actions.`;
  } catch (e) {
    $('#net-status').textContent = `Network failed to load: ${e.message}`;
  }
  renderMode();

  $('#run-demo').addEventListener('click', () => runReading(false));
  $('#run-live').addEventListener('click', () => runReading(true));
  $('#use-sample').addEventListener('click', () => { $('#lease').value = state.sample; });
  $('#clear-lease').addEventListener('click', () => { $('#lease').value = ''; $('#lease').focus(); });
  $('#hero-run').addEventListener('click', () => { $('#desk').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); runReading(false); });
  $('#verify').addEventListener('click', async () => {
    const { ok, total } = await verifyAll();
    $('#desk-status').textContent = `${ok} of ${total} signed answers verified against each reader's key.`;
  });
  $('#print').addEventListener('click', () => window.print());
  $('#download').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ product: 'Second Reading', ...state.last, note: 'Not legal advice.' }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'second-reading-findings.json' });
    a.click(); URL.revokeObjectURL(a.href);
  });

  const dlg = $('#settings');
  document.querySelectorAll('[data-open-settings]').forEach((b) => b.addEventListener('click', () => {
    const s = loadSettings() || { baseUrl: state.net ? state.net.manifest.llm_router.base_url : 'https://api.openai.com/v1', model: state.net ? state.net.network.llm_config.model_name : '' };
    $('#set-url').value = s.baseUrl || ''; $('#set-model').value = s.model || ''; $('#set-key').value = s.apiKey || '';
    dlg.showModal();
  }));
  $('#set-save').addEventListener('click', (e) => {
    e.preventDefault();
    const s = { baseUrl: $('#set-url').value.trim(), model: $('#set-model').value.trim(), apiKey: $('#set-key').value.trim() };
    try { new URL(s.baseUrl); } catch { $('#set-msg').textContent = 'Provider URL must be a full address, such as https://api.openai.com/v1'; return; }
    if (!s.model || !s.apiKey) { $('#set-msg').textContent = 'Model and key are both needed.'; return; }
    saveSettings(s, $('#set-remember').checked); dlg.close(); renderMode();
  });
  $('#set-delete').addEventListener('click', (e) => { e.preventDefault(); clearSettings(); dlg.close(); renderMode(); });
  $('#set-cancel').addEventListener('click', (e) => { e.preventDefault(); dlg.close(); });
}
boot();
