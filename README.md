# Second Reading

Read your lease from both sides before you sign it.

A renter pastes a lease. Four agents read it in the renter's own browser:

| Reader | What it does |
| --- | --- |
| Clause finder | Splits the lease into numbered clauses and tags the ones that set money, notice, access, repairs or rights. |
| Rules checker | Looks each tagged clause up in a library of Washington statute sections, quoted word for word, and says where they may conflict. Every verdict links to its source. |
| Plain-English explainer | Says what the renter agrees to, using the lease's own amounts. |
| Landlord's reader | Gives the landlord's reason for each clause and a fair version that still follows the quoted rule. |

Each reader's answer is signed in the browser with its own ECDSA P-256 key (Web Crypto), so the page can show who said what and check that no answer changed afterwards. **Verify signatures** re-checks every one.

**Not legal advice.** It points out the questions to ask before signing. For what a court would decide, the page sends renters to a tenant-rights organisation or a lawyer.

## Open agentic web files

This site follows the [Minimum Viable Specification for a Worldwide Agentic Web](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md):

| File | Role |
| --- | --- |
| [`agent-manifest.json`](agent-manifest.json) | Lists the `second_reading` network, its front agent, the hocon location, LLM router metadata, peer policy (closed), site actions and linking exports. |
| [`second_reading.network.json`](second_reading.network.json) | The agent network in the Neuro SAN data model, resolved to JSON: 5 agents, 2 site actions, JSON Schema inputs, `commondefs` replacement strings. `second_reading.hocon` is the same document (JSON is valid HOCON). |
| [`links.json`](links.json) | Peer-network link map (empty: this network calls no peers). |
| [`runtime.js`](runtime.js) | Browser runtime. Fetches the manifest, picks the network by exact name, validates it before any model call (duplicate names, unknown references, front agent, unsupported coded tools), then runs the agent loop: agents call agents as tools, site actions are argument-checked against their schema, and depth, call count, steps and time are all bounded. |
| [`site-actions.js`](site-actions.js) | The two site actions: `website_get_lease` (reads the pasted lease) and `website_lookup_rule` (returns a quoted rule with section and link). Both are read-only. |

Another agentic website can load this network by its URL, `https://<host>/<path>/second_reading`, and run it in its own visitor's browser with its own model key.

## Two ways to run a reading

- **Sample run (no key).** A scripted stand-in model drives the same network through the same runtime: same agent calls, same site actions, same signing. Its answers come from a fixed rule engine (`engine.js`), not from a language model, and the page labels them "Sample output". It makes no network calls at all.
- **Live run (your key).** Open **Model settings**, give any OpenAI-compatible provider URL that allows browser calls, a model name and your key. The key is kept in `sessionStorage` (or `localStorage` if you tick "Remember") and sent only to that provider. The lease goes only there too.

## The rule library

[`rules/wa.json`](rules/wa.json) holds six topics from the Washington Residential Landlord-Tenant Act, chapter 59.18 RCW, copied word for word from the Washington State Legislature's pages on 2026-12-25:

- Rent increase notice: [RCW 59.18.140](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.140)
- Deposit and move-in checklist: [RCW 59.18.260](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.260)
- Deposit statement and refund: [RCW 59.18.280](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.280)
- Landlord entry: [RCW 59.18.150](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.150)
- Waiver of tenant rights: [RCW 59.18.230](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.230)
- Landlord duties and repairs: [RCW 59.18.060](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.060)

Where the library has no rule (late fees, for example), the checker says "No rule in library" instead of guessing. City rules (Seattle, for example) are not included yet. The sample lease is written for this page; it is not a real lease or property.

## Run it locally

No build step and no dependencies.

```sh
cd agentic-lease
python3 -m http.server 8080      # or any static server
# open http://localhost:8080/
node --test tests/               # unit tests: engine verdicts, network validation, argument checks, citations
node tests/e2e.mjs               # headless check: loads the page, runs the sample, verifies signatures, screenshots to docs/
node tests/live-mock.mjs         # live path against a local fake OpenAI-compatible router (no real key)
```

Both browser scripts expect the site at http://127.0.0.1:8742/ and the local Playwright and Chromium headless shell paths at its top; edit them for your machine.

## Limits

- Washington State law only, six topics. Laws change; follow the links for the current text.
- The sample run's rule engine matches keywords and numbers; it can miss clauses that are worded differently.
- The live run asks the model for JSON findings; if a model answers in prose, the page shows that answer as unstructured.
- Signatures prove an answer did not change inside this session; the keys are made fresh per run and are not identities.
- The runtime calls the model without streaming.

## License

MIT. See [LICENSE](LICENSE). Statute text is public law published by the Washington State Legislature.
