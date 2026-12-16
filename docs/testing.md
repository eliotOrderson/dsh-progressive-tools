# Testing and evidence

## Required check

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run check
pnpm peers check
```

`check` runs type checking, lint, tests, build, and package validation, and must
pass before merge or release. The skipped cases are the PTC transport suite
(its `ctx.ptcRuntime` fixture no longer matches the executor package seam), the
`ToolsService.executionMode` scheduling assertion (that method now lives on the
executor pipeline), and a `run_code` budget case that needs a mounted PTC
executor. `pnpm run baseline` is a character measurement, not a paid task run.

| Suite | What it verifies |
| --- | --- |
| `catalog.spec.ts` | Group rules, lexical ranking, nested schema text, multilingual matching and estimates |
| `state.spec.ts` | Dynamic activation, expiry, LRU, budget and snapshot behavior |
| `plugin.spec.ts` | First assembly, discovery grants, routing, nested replay, nested host dispatch events, bundle defaults, disabled guidance in both modes, capability-summary family removal, Code Mode SDK and cleanup |
| `agent-loop.spec.ts` | Actual first request, serialized tool equality, leading system-message equality after discovery/status, volatile disabled updates, stable restore and frozen-surface behavior after late registration |
| `ptc.spec.ts` | Real host PTC bridge under ptc/both, both SDK renderers, direct-call denial, target validation and reload replay |
| `cost.spec.ts` | Exact search, family shape, budgets, guidance, dispatch envelopes, result reads, coding profile, offline cost accounting |
| `baseline-cli.spec.ts` | Deterministic character report for direct content and whole-object program returns |
| `remaining.spec.ts` | Autoload, auto profile, `run_code` model budget, cancellation, deferred-protocol probe, offline arms |
| `render.spec.ts` | Compact rendering: signatures, enums, nested and constrained schemas, repeat notes, budget notices, sentence cuts, truncation |
| `shared.spec.ts` | Wildcard matching, surface selection and rewrites (including disabled and PTC autoload exclusions), and the host-owned tool classification metadata |
| `remote.spec.ts` | Management-page catalog snapshot, disabled and fixed-reason projection, shared group metadata, mode-specific transport names, multi-scope union, live config provider, ignored-entry preservation, wildcard rejection, `setVisible`/`setTools`/session write method metadata, writes through the editor and missing-editor rejection |
| `session-tools.spec.ts` | Session overlay rules, canonical choice records and malformed-record folding, projection validation and unload/remount, remote read/write validation and per-session serialization, runtime isolation, global inheritance, autoload deferral, fork copies, plugin unload/remount, stable and dynamic policy |
| `client-page.spec.ts` | Management-page registration, three-state controls, roving tab stop, host-provided grouping by function and plugin, legacy snapshot fallback, collapsed deferred catalog with its nested disabled section and readable header, section and subgroup expand/collapse, disabled heading hierarchy, catalog description linkage, disclosure chevron/reduced-motion, pattern rewriting, disabled override, save failure/recovery (including the disabled list), autoload lock |
| `session-page.spec.ts` | Right-sidebar tab and guide registration, stable injected callbacks, three-state sections, collapsed deferred catalog with its nested disabled section and subgroups, fixed-tool locks, search filtering, grouping, locking and expansion restore, autoload editability, hidden-choice notice, per-row reset labels, optimistic saves and failure rollback, per-tool and reset-all inheritance, projection updates, session-switch cancellation and stale-content hiding |
| `docs.spec.ts` | Relative markdown links resolve, regression rows name live tests, changelog version matches `package.json` |

## Regression scenarios

Each symptom below appeared in a real session before it was fixed.

| Symptom | Test | Invariant it protects |
| --- | --- | --- |
| `tool_search` returns no matches after a plugin or MCP mount | `agent-loop.spec.ts` › keeps the deferred catalog after a registry change | Rebuild the catalog from the unrestricted view without altering the frozen prefix |
| `tool_dispatch` fails with "no longer registered" for preset-mounted tools | `agent-loop.spec.ts` › dispatches a deferred tool registered in an ancestor scope | Resolve agent view, then ancestor scopes, then the global registry |
| A visible agent-scope tool is denied as deferred | `plugin.spec.ts` › keeps agent-scope tools directly callable instead of deferring them | Agent-scope registrations are always direct and excluded from the deferred catalog |
| Discovery is lost after resuming a Code Mode search | `plugin.spec.ts` › restores discovery from a nested compact result through presentation meta | Restore from `tool/ptc-dispatch` metadata, not from parsing the plain-text body |
| A tool card reports the dispatcher instead of the target | `plugin.spec.ts` › rejects a name-only dispatch and unwraps a self-wrapped call | Presentation metadata resolves the unwrapped target |
| A deferred plan preview or image card has no nested target record to reconstruct from | `plugin.spec.ts` › records dispatched tools as nested host events for plan preview and image cards | Record the nested target with the host's log-only PTC dispatch events, including arguments, content, and meta |
| A repeat hides a schema the model never saw | `cost.spec.ts` › ignores marker-like text in history and repeats only from result metadata | Repeat ids come from salted presentation metadata, not from model text |
| A repeat record keeps a compacted-away schema hidden | `cost.spec.ts` › does not keep a definition alive through a repeat result after the full result leaves the surface | Only an intact result body proves the definition is visible |
| A pruned result keeps its schema hidden | `cost.spec.ts` › does not trust metadata once the rendered result was rewritten | Compare the visible body with the stored body before trusting metadata |
| A nested search hides a schema the program never returned | `cost.spec.ts` › does not treat a nested search as visible when the program did not return its text | Nested `run_code` results never prove model visibility |
| The prompt promises family discovery when the mode is `matched` | `plugin.spec.ts` › omits the family hint when family discovery is matched | Prompt claims match the active discovery mode |
| The legend calls a sibling's schema unseen while it is in history | `render.spec.ts` › documents every family marker the renderer emits | The legend claims only what this result can show |
| A state change saves but the row stays in the same group | `client-page.spec.ts` › moves a toggled tool between the groups without remounting | Groups derive from the live pattern list, not load-time catalog flags |
| A long deferred list buries related tools | `client-page.spec.ts` › groups built-in tools by function and plugin tools by plugin | Built-in names map to a function and plugin name prefixes map to a family |
| The deferred list is still a wall of rows after grouping | `client-page.spec.ts` › expands and collapses each section and pending group | Deferred subgroups start collapsed and toggle independently |
| The deferred catalog card is compressed inside the scrolling session pane | `client-page.spec.ts` › keeps page rows at content height | Auto grid rows keep their content height instead of compressing to the pane |
| Disabled tools drift outside the catalog card | `client-page.spec.ts` › keeps the disabled section inside the deferred catalog | The disabled section remains a nested subsection of the catalog card |
| Search leaks hidden toggle state after the query clears | `session-page.spec.ts` › locks search results open and restores the collapsed catalog after clearing | Search forces results open, locks the toggles, and restores the prior expansion when cleared |
| Two quick state changes bring a just-deferred tool back | `client-page.spec.ts` › does not resurrect a tool moved to the pending state | Pattern rewriting starts from the live list, never a stale snapshot |
| A disabled tool still appears in search or dispatch | `plugin.spec.ts` › hides a disabled tool from the request, search, status, dispatch, and direct calls | Disabled names leave the direct surface and the deferred catalog |
| A wildcard re-enables a disabled tool | `plugin.spec.ts` › lets disabled beat a wildcard on the runtime surface | Disabled names leave the request even under a matching pattern |
| An older Host snapshot leaves the deferred section empty | `client-page.spec.ts` › keeps pending tools actionable when an older host omits group metadata | Missing group metadata falls back to a visible group instead of dropping rows |
| A save reports success although the answer was lost | `client-page.spec.ts` › keeps the flip when the answer is lost but the write landed | Confirmation polls the reloaded Host state instead of trusting the RPC answer |

## New invariants

These guards protect behavior introduced after the symptoms above.

| Invariant | Test | Evidence |
| --- | --- | --- |
| The durable nested dispatch copy honors `tools/ptc-dispatch-log` listeners | `plugin.spec.ts` › shapes only the durable nested dispatch copy through tools/ptc-dispatch-log | Shape the settled log copy through the host waterfall with a raw-content fallback |

These tests use the real `AgentLoop`, real scope binding (`createScope` plus
`bindScopeParent`), and the real tool pipeline; they do not mock the registry.
When adding a host-shape scenario, model the scope layering instead of
registering everything globally. The PTC suite invokes the real registry
bindings but does not launch an interpreter. The request suite intercepts
streaming and needs no provider or credentials. The browser page suites run the
shipped `client.js` against a minimal hook fixture and fake slot, locale, session,
and remote services; they do not render a real DOM or prove styling in a live
profile. CI runs the check on Node 22.19.0 and 24.

## Manual deployment verification

After installing into a profile, run the deployment smoke test below: confirm
`dsh --profile <name> --dump-config` contains one `dsh-progressive-tools` row, then
in a fresh session search for an exact name, dispatch it, and confirm its usual
approval policy applied. Verify an approval-denied call, malformed arguments,
and restoration in a separate session. Also open the right sidebar's Tool
selection page, change a non-fixed tool, confirm another session and the global
management page keep their states, then reset it to global. If the deployment
uses PTC, exercise the real interpreter including cancellation and non-text
results.

## Cache-hit reports

Cache behavior is measured from durable session logs, not asserted in tests:
providers report `inputTokens` and `cacheReadTokens` on every
`assistant/message`, and the Host records each changed request on
`request/header`.

```sh
pnpm run cache-report                     # recent sessions, overall hit rate
pnpm run cache-report 31e505b8            # one session, per-step table
pnpm run cache-report --all --limit 5     # several, newest first
pnpm run cache-report <id> --json         # machine-readable summary
```

Read the report as follows:

- **hit** is `cacheReadTokens / (inputTokens + cacheReadTokens + cacheWriteTokens)`
  for that step, the same share the chat stats pill shows.
- **header** marks the first step after a `request/header` record. `change` is a
  real request change; `series` starts a new request series (for example after
  compaction) and is expected to miss.
- **+n / -n tools** lists declared tools that appeared or disappeared. Only a
  tool-list difference proves the tool surface changed; `same tool names` means
  the prefix changed for another reason.
- **header+drop** marks transitions that also dropped cached tokens by more than
  half; **cache drop** marks a drop without a header record (provider eviction,
  TTL, or a concurrent request).

The report is evidence, not a pass/fail gate: it needs a real provider session.
The `agent-loop.spec.ts` byte-equality assertions remain the deterministic gate
for prefix preservation.

## Evidence limits

Passing tests do not prove real provider cache hit rates, lower bills, or
end-to-end task success. Character-based token estimates are approximate. There
is no published real-task benchmark for every release. Compaction and session
storage migration stay host-owned and need deployment-specific verification.
`pnpm run test:coverage` is available but is separate from the release check.
