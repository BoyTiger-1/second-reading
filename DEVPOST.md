# Second Reading

Tagline: Paste a lease. Four agents read it in your browser: the clauses, cited Washington law, plain English, and the landlord's side.

## Inspiration
A lease is written by one side and signed by the other. The renter usually reads it alone, often in a hurry, and has no easy way to see which lines matter, what the law says about them, or why the landlord wrote them. We wanted the renter to see both readings of every clause before signing.

## What it does
Second Reading is an open agentic website. A renter pastes a lease and runs a reading. A front agent calls four readers:
- **Clause finder** tags clauses that set money, notice, access, repairs or rights.
- **Rules checker** compares each one with a library of Washington statute sections (chapter 59.18 RCW), quoted word for word and linked to the Legislature's pages, and says "may conflict", "ask about this", "looks in line" or "no rule in library".
- **Plain-English explainer** says what the renter is agreeing to, with the lease's own amounts.
- **Landlord's reader** gives the landlord's reason for the clause and a fair version that still follows the quoted rule.

Each reader's answer is signed in the browser with its own ECDSA key, and the renter can verify every signature, print the findings or download them as JSON. Without a key, a clearly labelled sample run drives the same network with a scripted stand-in and makes no network calls. With a key, it calls any OpenAI-compatible provider straight from the browser. The lease is never uploaded to us. It is not legal advice, and it says so.

## How we built it
- `agent-manifest.json` and `second_reading.network.json` follow the open agentic web MVP spec: the Neuro SAN data model resolved to JSON, a named front agent, JSON Schema inputs, site actions as toolbox entries, a closed peer policy and a linking export so other sites can load the network by URL.
- `runtime.js` is our own small browser runtime. It fetches the manifest, selects the network by exact name, validates it before any model call, and runs agents as tools with bounded depth, calls, steps and time. Site actions are checked against their schemas before they run.
- The rule library was copied from the Washington State Legislature's RCW pages, with a retrieval date.
- Plain HTML, CSS and JavaScript modules, no build step. Newsreader and IBM Plex Mono are self-hosted.

## Challenges we ran into
Keeping the checker honest. It only compares a clause with a quoted rule and says "no rule in library" when there is none, so it never makes up law. The sample run had to show the real agent flow without pretending to be a model, so it is labelled on every finding.

## Accomplishments that we're proud of
- The whole network runs in the visitor's browser, and its definition is public for other agentic sites to reuse.
- Every legal verdict links to the statute section it relied on.
- Both readings of a clause sit side by side on the first screen.

## What we learned
How the open agentic web spec splits a site into a public network, a runtime and site actions, and why grounding agents in a site's own data matters more than the model behind them.

## What's next for Second Reading
More states and city rules, each with quoted and dated sources; a move-in checklist generator for the deposit rule; streaming answers; and loading peer networks, such as a tenant-rights organisation's own agent site.

## Built with
html, css, javascript, web-crypto, neuro-san-agent-network-format, openai-compatible-api
