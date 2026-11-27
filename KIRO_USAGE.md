# How Kiro was used (running log for the write-up)

Fill this in as you go; the write-up quotes these counts. Judges include Kiro's own team.

| Feature | Where | Count / evidence |
|---|---|---|
| Specs (EARS requirements → design → tasks) | `.kiro/specs/*` | specs: 3 core + 2 apps (requirements written by hand; design + tasks by Kiro); tasks completed: _ |
| Property-based tests (Kiro spec correctness, IDE) | `tests/properties.test.mjs` | properties: 8; failures caught: _ (list each below) |
| Steering | `.kiro/steering/` | `numerics.md` (always), `apps.md` (fileMatch apps/**), `product.md` (manual) |
| Hooks | `.kiro/hooks/` | Kiro 1.5.49 needed trigger `PostFileSave` (docs also say `FileSave`, which does not load). 28 Nov: parity-on-save fired on saving `core/decide.mjs`, 29 passing. parity-on-save runs: 1+; failures caught: _; no-fakes blocks: _ |
| Custom agent `new-app` | `.kiro/agents/new-app.json` | third app scaffolded live in: _ s |
| Custom agent `reviewer` + kiro-cli in CI | `.github/workflows/ci.yml` | PR reviews posted: _; real bugs caught: _ |
| MCP | _ | _ |

## Written outside Kiro (for honesty in the write-up)
- Requirements files in `.kiro/specs/*/requirements.md`, the steering files, the hooks and the agent configs were drafted with Claude Code on 27 Nov.
- `core/` and both apps (`apps/engine-life`, `apps/stethoscope`) were written with Claude Code on 28 Nov and pass the 29 tests. **Do not claim Kiro wrote them.**
- What Kiro does (fill in only what really happens): run the specs to produce `design.md` + `tasks.md` and check each task against the code; the save hooks (parity, no-fakes) on every edit; the `reviewer` agent on each change; the `new-app` agent scaffolding a third app (laptop-fan monitor) live in the video; any bug a Kiro property test or hook catches.
- Oracle-side scripts, the sensor probe, the landing page and the Pages workflow: see `DISCLOSURE.md`.

## PBT failures caught
1. _

## One honest "Kiro got this wrong"
_
