import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readLease } from '../engine.js';
import { validateNetwork, checkArgs } from '../runtime.js';

const lease = readFileSync(new URL('../sample-lease.txt', import.meta.url), 'utf8');
const net = JSON.parse(readFileSync(new URL('../second_reading.network.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(readFileSync(new URL('../agent-manifest.json', import.meta.url), 'utf8'));
const rules = JSON.parse(readFileSync(new URL('../rules/wa.json', import.meta.url), 'utf8'));

test('sample lease verdicts', () => {
  const v = Object.fromEntries(readLease(lease).map((r) => [r.clause.id, [r.topic, r.rules.verdict]]));
  assert.deepEqual(v[2], ['rent_increase', 'conflict']);
  assert.deepEqual(v[3], ['late_fee', 'no-rule']);
  assert.deepEqual(v[4], ['deposit_checklist', 'check']);
  assert.deepEqual(v[5], ['deposit_return', 'conflict']);
  assert.deepEqual(v[6], ['entry', 'conflict']);
  assert.deepEqual(v[7], ['repairs', 'check']);
  assert.deepEqual(v[8], ['waiver', 'conflict']);
});
test('deposit returned in 21 days is in line', () => {
  const r = readLease('5. Return of deposit. Landlord will return the deposit within 21 days.');
  assert.equal(r[0].rules.verdict, 'ok');
});
test('network validates and manifest points at it', () => {
  const e = manifest.networks[0];
  assert.equal(e.hocon, './second_reading.network.json');
  assert.ok(validateNetwork(net, e.front_man));
});
test('validator rejects duplicates, unknown refs and a bad front agent', () => {
  const dup = { tools: [...net.tools, net.tools[1]] };
  assert.throws(() => validateNetwork(dup, 'second_reading'), /Duplicate/);
  const bad = structuredClone(net); bad.tools[0].tools.push('nobody');
  assert.throws(() => validateNetwork(bad, 'second_reading'), /unknown tool/);
  assert.throws(() => validateNetwork(net, 'missing'), /Front agent/);
});
test('argument checks', () => {
  assert.match(checkArgs({ type: 'object', required: ['topic'], properties: { topic: { type: 'string' } } }, {}), /Missing/);
  assert.equal(checkArgs({ type: 'object', properties: { topic: { type: 'string' } } }, { topic: 'entry' }), null);
});
test('every rule cites an official RCW page', () => {
  for (const r of rules.rules) assert.match(r.url, /^https:\/\/app\.leg\.wa\.gov\/RCW\/default\.aspx\?cite=59\.18\.\d+$/);
});
