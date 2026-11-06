# SeatSync documentation

Read in this order.

| File | Audience | What it answers |
|---|---|---|
| [00-workflow.md](00-workflow.md) | everyone | How the project was built, phase by phase, and what is done |
| [01-architecture.md](01-architecture.md) | developers | Stack, folder layout, request lifecycle, security model |
| [02-product-spec.md](02-product-spec.md) | everyone | What the product does, rules, catalogue, assumptions |
| [03-setup.md](03-setup.md) | developers | How to run it from a fresh clone |
| [04-project-register.md](04-project-register.md) | everyone | All FR/DR/NFR requirements, decisions, progress, and open items |
| [05-design-system.md](05-design-system.md) | designers/developers | Visual system, components, screens, responsive rules |
| [06-demo-script.md](06-demo-script.md) | presenter | 10-minute walkthrough for the professors and TA |
| [07-viva-questions.md](07-viva-questions.md) | presenter | Comprehensive DBMS viva questions with formal answers |
| [08-master-project-reference.md](08-master-project-reference.md) | everyone | Master reference: all changes, complete schemas, relationship sets for ER modeling, and normalization dependency diagrams |
| [09-presentation-and-viva-guide.md](09-presentation-and-viva-guide.md) | presenters & team | Step-by-step instructions for the slide deck, ER-to-Relational conversion, BCNF proofs, and concurrency demonstrations |
| [AI_HANDOFF.md](AI_HANDOFF.md) | next developer/AI | Current state, invariants, next step, known pitfalls |
| [adr/](adr/) | developers | Why specific technical decisions were made |
| [dbms/](dbms/) | presenter + evaluators | Where each DBMS concept is implemented, ER diagrams, normalization proofs, and psql scripts |
| [theory/](theory/) | presenter | Pure theory notes: relational model, normal forms, 2PL, indexing, serializability |

**Rule:** documentation describes the code that exists. If a doc and the code disagree, the
code is wrong or the doc is stale — fix one before the demo.
