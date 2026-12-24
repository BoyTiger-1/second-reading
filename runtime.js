// Second Reading browser runtime.
// Loads agent-manifest.json, fetches the declared network definition (Neuro SAN
// agent-network data model, serialised as JSON), validates it before any model
// call, and runs the front agent in the page. Agents call other agents as tools,
// and call site actions registered by the page. Two model adapters: an
// OpenAI-compatible router called straight from the browser with the user's own
// key, and a scripted stand-in model for the sample run (no network at all).

const LIMITS = { maxDepth: 4, maxInvocations: 40, maxSteps: 10, maxMs: 180000 };

export class NetworkError extends Error {}

export async function loadNetwork(siteBase, name) {
  const base = new URL(siteBase, location.href);
  const mres = await fetch(new URL('agent-manifest.json', base), { credentials: 'omit' });
  if (!mres.ok) throw new NetworkError(`agent-manifest.json: HTTP ${mres.status}`);
  const manifest = await mres.json();
  const entry = (manifest.networks || []).find((n) => n.name === name);
  if (!entry) throw new NetworkError(`No network named "${name}" in the manifest.`);
  const nres = await fetch(new URL(entry.hocon, base), { credentials: 'omit' });
  if (!nres.ok) throw new NetworkError(`${entry.hocon}: HTTP ${nres.status}`);
  const network = await nres.json();
  validateNetwork(network, entry.front_man);
  return { manifest, entry, network };
}

export function validateNetwork(net, frontMan) {
  if (!net || typeof net !== 'object' || !Array.isArray(net.tools) || !net.tools.length)
    throw new NetworkError('Network has no tools list.');
  const names = new Set();
  for (const t of net.tools) {
    if (!t || typeof t.name !== 'string' || !t.name) throw new NetworkError('A tool has no name.');
    if (names.has(t.name)) throw new NetworkError(`Duplicate agent or tool name: ${t.name}`);
    names.add(t.name);
    if (t.class) throw new NetworkError(`Coded tool "${t.name}" is not supported by this runtime.`);
  }
  const front = net.tools.find((t) => t.name === frontMan);
  if (!front || !front.instructions) throw new NetworkError(`Front agent "${frontMan}" is missing or has no instructions.`);
  for (const t of net.tools) {
    for (const ref of t.tools || []) {
      if (typeof ref === 'string' && /^https?:\/\//.test(ref)) continue;
      if (typeof ref === 'object' && ref && ref.url) continue;
      if (!names.has(ref)) throw new NetworkError(`"${t.name}" refers to unknown tool "${ref}".`);
    }
  }
  return true;
}

function fill(text, net) {
  const rep = (net.commondefs && net.commondefs.replacement_strings) || {};
  let out = String(text || '');
  for (let i = 0; i < 3; i++) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in rep ? rep[k] : m));
  return out;
}

// Minimal JSON Schema check for object arguments (type, required, string/number/enum).
export function checkArgs(schema, args) {
  if (!schema || schema.type !== 'object') return null;
  if (!args || typeof args !== 'object') return 'Arguments must be an object.';
  for (const r of schema.required || []) if (!(r in args)) return `Missing argument "${r}".`;
  for (const [k, v] of Object.entries(args)) {
    const p = (schema.properties || {})[k];
    if (!p) { if (schema.additionalProperties === false) return `Unknown argument "${k}".`; continue; }
    if (p.type === 'string' && typeof v !== 'string') return `"${k}" must be text.`;
    if (p.type === 'integer' && !Number.isInteger(v)) return `"${k}" must be a whole number.`;
    if (p.enum && !p.enum.includes(v)) return `"${k}" must be one of ${p.enum.join(', ')}.`;
  }
  return null;
}

export class Runtime {
  constructor({ network, frontMan, actions, model, confirm, onEvent, limits }) {
    this.net = network;
    this.front = frontMan;
    this.actions = actions || {};          // name -> {description, parameters, effect, handler}
    this.model = model;                    // async ({agent, messages, tools}) => {content, tool_calls}
    this.confirm = confirm || (async () => false);
    this.onEvent = onEvent || (() => {});
    this.limits = { ...LIMITS, ...(limits || {}), maxSteps: Math.min(network.max_steps || LIMITS.maxSteps, 20) };
    this.byName = Object.fromEntries(network.tools.map((t) => [t.name, t]));
  }

  schemaFor(name) {
    const t = this.byName[name];
    if (t && t.toolbox) {
      const a = this.actions[t.toolbox];
      if (!a) return null;
      return { type: 'function', function: { name, description: a.description, parameters: a.parameters } };
    }
    if (t && t.function) return { type: 'function', function: { name, description: t.function.description, parameters: t.function.parameters || { type: 'object', properties: {} } } };
    return null;
  }

  async run(request, signal) {
    this.count = 0;
    this.started = Date.now();
    this.signal = signal;
    return this.callAgent(this.front, { request }, 0);
  }

  guard(depth) {
    if (this.signal && this.signal.aborted) throw new NetworkError('Stopped.');
    if (depth > this.limits.maxDepth) throw new NetworkError('Too many nested agent calls.');
    if (++this.count > this.limits.maxInvocations) throw new NetworkError('Too many agent and tool calls in one run.');
    if (Date.now() - this.started > this.limits.maxMs) throw new NetworkError('The run took too long and was stopped.');
  }

  async callAgent(name, args, depth) {
    this.guard(depth);
    const agent = this.byName[name];
    const err = checkArgs(agent.function && agent.function.parameters, args);
    if (err) return `Error from tool: ${err}`;
    await this.onEvent({ type: 'agent-start', agent: name, depth, args });
    const tools = (agent.tools || []).map((r) => (typeof r === 'string' ? this.schemaFor(r) : null)).filter(Boolean);
    const messages = [
      { role: 'system', content: fill(agent.instructions, this.net) },
      { role: 'user', content: args.request },
    ];
    for (let step = 0; step < this.limits.maxSteps; step++) {
      const reply = await this.model({ agent: name, messages, tools, signal: this.signal });
      const calls = reply.tool_calls || [];
      messages.push({ role: 'assistant', content: reply.content || null, ...(calls.length ? { tool_calls: calls } : {}) });
      if (!calls.length) {
        await this.onEvent({ type: 'agent-end', agent: name, depth, content: reply.content || '' });
        return reply.content || '';
      }
      for (const call of calls) {
        let parsed;
        try { parsed = JSON.parse(call.function.arguments || '{}'); } catch { parsed = null; }
        const out = parsed === null ? 'Error from tool: arguments were not valid JSON.' : await this.dispatch(name, call.function.name, parsed, depth);
        messages.push({ role: 'tool', tool_call_id: call.id, content: typeof out === 'string' ? out : JSON.stringify(out) });
      }
      if (messages.length > 60) messages.splice(2, messages.length - 40); // bounded history
    }
    const msg = 'Stopped after the step limit without a final answer.';
    await this.onEvent({ type: 'agent-end', agent: name, depth, content: msg, error: true });
    return msg;
  }

  async dispatch(caller, toolName, args, depth) {
    const agent = this.byName[caller];
    if (!(agent.tools || []).includes(toolName)) return `Error from tool: "${toolName}" is not available to ${caller}.`;
    const t = this.byName[toolName];
    if (t.toolbox) {
      this.guard(depth + 1);
      const a = this.actions[t.toolbox];
      if (!a) return `Error from tool: site action "${t.toolbox}" is not registered on this page.`;
      const err = checkArgs(a.parameters, args);
      if (err) return `Error from tool: ${err}`;
      if (a.effect && a.effect !== 'read') {
        const ok = await this.confirm({ action: t.toolbox, destination: location.origin, args });
        if (!ok) return { status: 'cancelled' };
      }
      await this.onEvent({ type: 'action', agent: caller, action: t.toolbox, args });
      try { return { status: 'succeeded', result: await a.handler(args) }; }
      catch (e) { return a.effect === 'read' ? `Error from tool: ${e.message}` : { status: 'unknown', reason: e.message }; }
    }
    return this.callAgent(toolName, args, depth + 1);
  }
}

// ---------- model adapters ----------

export function routerModel({ baseUrl, apiKey, model }) {
  return async ({ messages, tools, signal }) => {
    const res = await fetch(baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      signal,
      credentials: 'omit',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, ...(tools.length ? { tools } : {}) }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new NetworkError(`Model router answered HTTP ${res.status}. ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const m = (data.choices && data.choices[0] && data.choices[0].message) || {};
    return { content: m.content || '', tool_calls: m.tool_calls || [] };
  };
}

// Scripted stand-in: for each agent, a fixed list of tool calls, then a final
// answer computed by a deterministic function from the tool results it saw.
export function scriptedModel(scripts) {
  return async ({ agent, messages }) => {
    await new Promise((r) => setTimeout(r, 120));
    const s = scripts[agent];
    const done = messages.filter((m) => m.role === 'assistant').length;
    const plan = s.calls(messages);
    if (done < plan.length) {
      const [name, args] = plan[done];
      return { content: '', tool_calls: [{ id: `${agent}-${done}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] };
    }
    const results = messages.filter((m) => m.role === 'tool').map((m) => { try { return JSON.parse(m.content); } catch { return m.content; } });
    return { content: s.answer(results, messages), tool_calls: [] };
  };
}
