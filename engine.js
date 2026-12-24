// Deterministic lease reader used by the sample run (no model, no network calls).
// It finds clauses by keyword, compares numbers with the quoted rule, and fills
// fixed explanation templates. Output is labelled "sample" everywhere it shows.

export function splitClauses(text) {
  const lines = String(text || '').replace(/\r/g, '').split(/\n\s*\n|\n(?=\s*\d{1,2}[.)]\s)/);
  const clauses = [];
  let n = 0;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    const m = t.match(/^(\d{1,2})[.)]\s+(.*)$/s);
    if (m) clauses.push({ id: Number(m[1]), text: m[2].replace(/\s+/g, ' ') });
    else if (t.length > 40 && !/^SAMPLE\b/.test(t)) clauses.push({ id: 100 + (++n), text: t.replace(/\s+/g, ' ') });
  }
  return clauses;
}

const TOPICS = [
  ['rent_increase', /(raise|increase)[^.]{0,40}rent|rent[^.]{0,40}(raise|increase)/i],
  ['deposit_return', /(return|refund)[^.]{0,60}deposit|deposit[^.]{0,60}(return|refund)/i],
  ['deposit_checklist', /(security )?deposit/i],
  ['entry', /\benter\b|\bentry\b|access to the (unit|premises)/i],
  ['waiver', /\bwaive|class action|jury trial/i],
  ['repairs', /as[- ]is|repairs?\b/i],
  ['late_fee', /late (charge|fee)/i],
];

export function topicOf(clause) {
  for (const [id, re] of TOPICS) if (re.test(clause.text)) return id;
  return 'other';
}

const days = (s) => {
  const words = { one: 1, two: 2, three: 3, five: 5, seven: 7, ten: 10, fourteen: 14, thirty: 30, sixty: 60, ninety: 90 };
  const m = s.match(/(\d{1,3}|one|two|three|five|seven|ten|fourteen|thirty|sixty|ninety)\s*(?:\(\d+\)\s*)?(?:calendar\s+)?days?/i);
  if (!m) return null;
  return /\d/.test(m[1]) ? Number(m[1]) : words[m[1].toLowerCase()];
};
const money = (s) => (s.match(/\$[\d,]+(?:\.\d\d)?/) || [null])[0];

export function check(clause, topic, lease) {
  const t = clause.text;
  switch (topic) {
    case 'rent_increase': {
      const d = days(t);
      if (/any time|anytime/i.test(t) || (d !== null && d < 90))
        return { verdict: 'conflict', rule: topic, text: `The clause allows a rent increase ${d !== null ? `on ${d} days' notice` : 'without the required notice'}${/any time|during the term/i.test(t) ? ' during the term' : ''}. The quoted rule asks for at least 90 days' written notice, and no increase before the term ends.` };
      return { verdict: 'check', rule: topic, text: 'Compare the notice period in this clause with the 90 days in the quoted rule.' };
    }
    case 'deposit_return': {
      const d = days(t);
      if (d !== null && d > 30) return { verdict: 'conflict', rule: topic, text: `The clause gives the landlord ${d} days. The quoted rule gives 30 days after the tenancy ends and the renter moves out.` };
      return { verdict: d ? 'ok' : 'check', rule: topic, text: d ? `${d} days is within the 30 days in the quoted rule.` : 'The clause sets no deadline. The quoted rule sets 30 days.' };
    }
    case 'deposit_checklist': {
      const has = /check-?list|condition (report|statement)|move-in (inspection|statement)/i.test(lease);
      return has
        ? { verdict: 'ok', rule: topic, text: 'The lease mentions a move-in checklist or condition statement, which the quoted rule requires before a deposit is collected.' }
        : { verdict: 'check', rule: topic, text: 'The lease takes a deposit but never mentions the signed move-in checklist the quoted rule requires. Ask for it before paying.' };
    }
    case 'entry': {
      if (/without notice|any time|anytime|at all times/i.test(t))
        return { verdict: 'conflict', rule: topic, text: "The clause allows entry at any time without notice. The quoted rule asks for at least two days' written notice, at reasonable times, except in an emergency." };
      const d = days(t);
      if (d !== null && d < 2) return { verdict: 'conflict', rule: topic, text: `The clause gives ${d} day's notice; the quoted rule asks for at least two days (one day to show the unit).` };
      return { verdict: 'check', rule: topic, text: "Check that the clause gives two days' written notice and reasonable times." };
    }
    case 'waiver':
      return { verdict: 'conflict', rule: topic, text: 'The clause asks the renter to give up a right to bring or join a class action. The quoted rule says no rental agreement may provide that.' };
    case 'repairs':
      if (/as[- ]is|all repairs|responsible for (all )?repairs/i.test(t))
        return { verdict: 'check', rule: topic, text: 'The clause shifts repairs to the renter. The quoted rule puts a duty on the landlord to keep the unit fit and repaired, apart from ordinary wear. Ask which repairs are meant.' };
      return { verdict: 'check', rule: topic, text: 'Compare who pays for repairs with the landlord duties in the quoted rule.' };
    case 'late_fee':
      return { verdict: 'no-rule', rule: '', text: 'This site has no rule for late charges in its library yet, so nothing was checked. Ask a tenant-rights group about local limits.' };
    default:
      return { verdict: 'ok', rule: '', text: 'No rule in this library covers this clause.' };
  }
}

export function explain(clause, topic) {
  const t = clause.text, d = days(t), m = money(t);
  const S = {
    rent_increase: `Your rent could go up${/any time|during the term/i.test(t) ? ' before the year is over' : ''}${d ? `, with only ${d} days' warning` : ''}. Plan your budget around that risk.`,
    deposit_return: `After you move out, you wait${d ? ` up to ${d} days` : ''} to get your deposit back, minus whatever the landlord deducts.`,
    deposit_checklist: `You hand over ${m || 'a deposit'} before moving in. Without a signed list of the unit's condition, it is your word against theirs about damage.`,
    entry: `The landlord or their workers can come into your home${/without notice/i.test(t) ? ' without telling you first' : ''}.`,
    waiver: 'You promise not to join other renters in a group lawsuit against the landlord.',
    repairs: `You take the place as it is, and you pay to fix things${/plumbing|heating/i.test(t) ? ', even plumbing and heating' : ''}.`,
    late_fee: `If rent arrives after the deadline, you pay ${m || 'an extra charge'} on top.`,
    other: 'An ordinary term. Read it, but nothing here stands out.',
  };
  return { verdict: 'check', rule: '', text: S[topic] || S.other };
}

export function landlordSide(clause, topic) {
  const S = {
    rent_increase: 'A landlord wants room to cover rising taxes and costs. A fair version: a fixed rent for the term, with any increase at renewal after 90 days\' written notice.',
    deposit_return: 'Repairs and invoices take time to collect after move-out. A fair version: an itemised statement and refund within 30 days, as the rule says.',
    deposit_checklist: 'The deposit protects against damage and unpaid rent. A fair version: a dated move-in checklist both sides sign, with photos, so deductions are clear.',
    entry: 'Landlords need access for repairs, inspections and showings. A fair version: two days\' written notice with a time window, and entry without notice only in an emergency.',
    waiver: 'Landlords want to avoid costly group claims. This term is likely to be treated as unenforceable under the quoted rule, so a fair landlord would remove it.',
    repairs: 'Some landlords want renters to handle small fixes they cause. A fair version: renter pays for damage they cause; landlord keeps plumbing, heating and structure working.',
    late_fee: 'Late rent costs the landlord time and can affect their own payments. A fair version: a stated grace period and a fixed, written fee.',
    other: 'A routine house rule that protects the property and other residents.',
  };
  return { verdict: 'check', rule: '', text: S[topic] || S.other };
}

export function readLease(text) {
  const clauses = splitClauses(text);
  return clauses.map((c) => {
    const topic = topicOf(c);
    return { clause: c, topic, rules: check(c, topic, text), plain: explain(c, topic), landlord: landlordSide(c, topic) };
  });
}
