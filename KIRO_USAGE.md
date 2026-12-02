# How Kiro was used (running log for the write-up)

Fill this in as you go; the write-up quotes these counts. Judges include Kiro's own team.

| Feature | Where | Count / evidence |
|---|---|---|
| Specs (EARS requirements → design → tasks) | `.kiro/specs/*` | specs: 3 core + 2 apps (requirements drafted with Claude Code; design + tasks by Kiro). **core-decide, 28 Nov:** Kiro's spec agent restructured the requirements (glossary, new Requirement 2 on the reason string), wrote design.md + tasks.md and found 2 untested criteria (R2.3/2.4 reason prefix, R2.5 number formatting); 4.57 credits, 7 min 31 s. "Run all tasks": 9 of 9 done, Kiro wrote 3 property tests in `tests/signal.test.mjs` (29 → 32 tests), design audit found no gaps, no-fakes clean; 3.62 credits, 8 min 52 s. Other specs: requirements only; not run through Kiro's spec agent. |
| Property-based tests (Kiro spec correctness, IDE) | `tests/properties.test.mjs`, `tests/signal.test.mjs` | properties: 8 drafted with Claude Code + 3 written by Kiro (core-decide tasks 1.1, 2.1); failures caught by a property test: none recorded (the one real catch came from a hook, below) |
| Steering | `.kiro/steering/` | `numerics.md` (always), `apps.md` (fileMatch apps/**), `product.md` (manual) |
| Hooks | `.kiro/hooks/` | 4 hooks: `parity-on-save`, `no-fakes-on-save`, `spec-sync` (PostFileSave, agent prompt) and `tests-on-stop` (Stop, command). **28 Nov, 02:50, real catch:** asked Kiro's agent to change `rulLower <= need` to `<` in `core/decide.mjs`; on save `parity-on-save` made it run `npm test`, it quoted the failing test `decide: boundary is inclusive and matches the oracle vectors` (`false !== true`), reverted to `<=`, re-ran: 29 pass. `tests-on-stop` then ran. 0.31 credits, 1 min 35 s. Failures caught: 1; no-fakes blocks: 0 |
| Custom agent `new-app` | `.kiro/agents/new-app.json` | **28 Nov, 03:52:** scaffolded `apps/laptop-fan/` (microphone-only, 6 log bands from 200 Hz, 30 s listen) plus `.kiro/specs/laptop-fan/requirements.md` from one prompt: 6 files, 679 lines, **4 min 59 s, 3.17 credits**. Written by Kiro, not edited since. Imports only `core/index.mjs`; no-fakes hook fired on each save and stayed clean; 32 tests still pass; page loads with no console errors. `spec-sync` hook fired on its requirements and listed the criteria with no test yet. Not yet run on a real laptop microphone. Not re-recorded on camera; the video shows the app Kiro wrote, running unchanged, plus this log. |
| Custom agent `reviewer` + kiro-cli in CI | `.kiro/agents/reviewer.json` | **28 Nov, in the IDE:** reviewed `core/` and `apps/` against steering + specs (53 tool calls, 2.53 credits). 6 findings, all checked by hand and resolved: (1) `core/features.mjs` had no 2**53 guard on `sx`/`sxx` (numerics rule 2), fixed; (2) Engine Life never showed the oracle coverage/width (R2.2) and `metrics.json` did not store them, so the oracle now saves `coverage_cqr`/`width_cqr` (re-run matched every other value exactly), the app shows them and the test requires equality; (3) Stethoscope gave no text when the motion rate is too low (R1.4), fixed; (4) no photo of the spot (R3.3), built; (5) it switches sensor on a denied permission instead of offering a choice (R1.2): spec changed to match the one-tap design; (6) minP wording (R3.2), fixed. Areas it reported clean: decide, conformal, cusum, signal, imports, no clocks/randomness, no `DeviceMotionEvent.interval`. kiro-cli in CI: wired in `.github/workflows/ci.yml` but **never ran** (needs a `KIRO_API_KEY`, which this plan doesn't issue). |
| MCP | not used | — |

## Written outside Kiro (for honesty in the write-up)
- Requirements files in `.kiro/specs/*/requirements.md`, the steering files, the hooks and the agent configs were drafted with Claude Code on 27 Nov.
- `core/` and both apps (`apps/engine-life`, `apps/stethoscope`) were written with Claude Code on 28 Nov and passed the 29 tests that existed then. **Do not claim Kiro wrote them.** The 3 property tests at the end of `tests/signal.test.mjs` were written by Kiro.
- What Kiro does (fill in only what really happens): run the specs to produce `design.md` + `tasks.md` and check each task against the code; the save hooks (parity, no-fakes) on every edit; the `reviewer` agent on each change; the `new-app` agent scaffolding a third app (laptop-fan monitor) live in the video; any bug a Kiro property test or hook catches.
- Oracle-side scripts, the sensor probe, the landing page and the Pages workflow: see `DISCLOSURE.md`.
- 2 Dec: Stethoscope's real-recording mode, `tools/replay-eval/` (MIMII fan evaluation), `tests/samples.test.mjs` and the `cusum.h` re-tune (6 → 18) were written with Claude Code, **not Kiro**. `apps/laptop-fan/` is still exactly as Kiro's `new-app` agent wrote it.

## PBT failures caught
None recorded.

## What we learned about Kiro 1.5.49 hooks (worth a line in the write-up)
1. The trigger has to be `PostFileSave`; `FileSave` does not load.
2. These `.kiro/hooks/*.json` hooks run inside a Kiro chat session, when the **agent** saves a file. A save you make by hand in the editor does not fire them. (An earlier line here said a hand save fired the parity hook; that was not true and has been removed.)
3. For `PostFileSave` and `PostToolUse`, a command hook's output is discarded (`sendStdout: false, sendStderr: false`), so a failing `npm test` was invisible to the agent. Fix: make save hooks agent-prompt hooks ("run `npm test` now…"), and use a `Stop` command hook as the hard gate, since a Stop hook exiting 1 sends its output back and the agent keeps working.
4. Kiro's shell is Windows PowerShell 5.1: `&&` is a parse error, and `bash` resolves to WSL. The no-fakes check was ported to Node (`scripts/no_fakes.mjs`, `npm run no-fakes`) so it runs the same in Kiro, CI and Git Bash.
5. Hooks showed "(disabled)" until the window was reloaded after the folder was trusted, even though the files said `"enabled": true`.

## One honest "Kiro got this wrong"
Not a code mistake but a tooling one: the hook docs name the save trigger `FileSave`, but only `PostFileSave` loads in Kiro 1.5.49, and a command hook's output on save never reached the agent, so a failing test was invisible until the save hooks became agent prompts with a `Stop` gate (lessons 1–3 above).
