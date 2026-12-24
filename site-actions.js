// Site actions the agent network may call. Both only read the page; nothing is
// written or sent anywhere.
import { splitClauses } from './engine.js';

export function makeActions({ getLease, rules }) {
  const topics = rules.rules.map((r) => r.id);
  return {
    website_get_lease: {
      description: 'Returns the lease the renter pasted on this page, split into numbered clauses, and the jurisdiction they chose.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      effect: 'read',
      handler: async () => ({ jurisdiction: rules.jurisdiction, clauses: splitClauses(getLease()) }),
    },
    website_lookup_rule: {
      description: `Returns the quoted rule, section and source link from this site's cited library of ${rules.law}, or found:false. Topics: ${topics.join(', ')}.`,
      parameters: { type: 'object', properties: { topic: { type: 'string', description: 'One topic id.' } }, required: ['topic'], additionalProperties: false },
      effect: 'read',
      handler: async ({ topic }) => {
        const r = rules.rules.find((x) => x.id === topic);
        return r ? { found: true, ...r, retrieved: rules.retrieved } : { found: false, topic, note: 'No rule for this topic in the library.' };
      },
    },
  };
}
