# Testing and evidence

## Required check

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run check
pnpm peers check
```

`check` runs type checking, lint, tests, build, and package validation.
It must pass before merge or release. The current snapshot has 92 tests across
ten files, run against host `0.2.2-rc.5`: 86 pass and 6 are skipped.
Counts are a snapshot, not a coverage guarantee. The skipped cases are the PTC
transport suites (their `ctx.ptcRuntime` fixture no longer matches the executor
package seam), the `ToolsService.executionMode` scheduling assertion (that
method now lives on the executor pipeline), and the `run_code` budget case
(it needs a mounted PTC executor). `pnpm run baseline` is a
local character measurement, not a paid task run.

| Suite | What it verifies |
| --- | --- |
| `catalog.spec.ts` | Group rules, lexical ranking, nested schema text, multilingual matching and estimates |
| `state.spec.ts` | Dynamic activation, expiry, LRU, budget and snapshot behavior |
| `plugin.spec.ts` | First assembly, discovery grants, routing, top-level/nested replay, legacy records and cleanup |
| `agent-loop.spec.ts` | Actual first request, serialized tool equality and leading system-message equality after discovery/status |
| `ptc.spec.ts` | Real host PTC bridge under ptc/both, both SDK renderers, direct-call denial, target validation and reload replay |
| `cost.spec.ts` | Exact search, family shape, budgets, guidance, dispatch envelopes, result reads, coding profile, offline cost accounting |
| `baseline-cli.spec.ts` | Deterministic character report for direct content and whole-object program returns |
| `remaining.spec.ts` | Autoload, auto profile, `run_code` model budget, cancellation, deferred-protocol probe, offline arms |
| `remote.spec.ts` | Management-page catalog snapshot, multi-scope union, live config provider, `setVisible` write and missing-editor rejection |
| `client-page.spec.ts` | Management-page registration, grouping, switch rewriting, save failure/recovery, autoload lock |

## Regression scenarios

Each of these symptoms appeared in real sessions before it was fixed. Keep the
test names stable: they are the regression gate, not illustrative examples.

| Symptom | Test | Invariant it protects |
| --- | --- | --- |
| `tool_search` returns no matches after a plugin or MCP mount | `agent-loop.spec.ts` › keeps the deferred catalog after a registry change | A registry change rebuilds the catalog from the unrestricted view, and never alters the frozen stable tool prefix |
| `tool_dispatch` fails with "no longer registered" for preset-mounted tools | `agent-loop.spec.ts` › dispatches a deferred tool registered in an ancestor scope | Dispatch resolves the agent view, then each ancestor scope, then the global registry |
| A switch saves but the row stays in the same group | `client-page.spec.ts` › moves a toggled tool between the groups without remounting | Groups derive from the page's live pattern list, not the load-time catalog flags |
| Two quick switches bring a just-disabled tool back | `client-page.spec.ts` › does not resurrect a disabled tool on the next toggle | Pattern rewriting starts from the live list, never the stale snapshot |
| A save reports success although the answer was lost | `client-page.spec.ts` › keeps the flip when the answer is lost but the write landed | Confirmation polls the reloaded Host state instead of trusting the RPC answer |

Tests in this table use the real `AgentLoop`, real scope binding
(`createScope` + `bindScopeParent`), and real tool pipeline; they do not mock
the registry. When adding a host-shape scenario, model the scope layering
instead of registering everything globally.

The PTC suite uses a `ctx.ptcRuntime` binding fixture: it invokes the real registry
bindings and durable dispatch pipeline but does not launch a TypeScript or
Python interpreter. The request suite intercepts streaming; it uses no remote
provider or credentials. CI runs the required check on Node 22.19.0 and 24.

## Manual deployment verification

Use the [getting-started smoke test](getting-started.md) in the target profile.
Verify an allowed call, an approval-denied call, malformed arguments, and
restoration in a separate session. Exercise the real language runtime if the
deployment uses PTC, including cancellation and non-text results.

## Cache-hit reports

Real cache behavior is measured from durable session logs, not asserted in
tests: providers report `inputTokens` and `cacheReadTokens` on every
`assistant/message`, and the Host records each changed request on
`request/header`. `pnpm run cache-report <session-id>` folds both into a
per-step report:

```sh
pnpm run cache-report                     # recent sessions, overall hit rate
pnpm run cache-report 31e505b8            # one session, per-step table
pnpm run cache-report --all --limit 5     # several, newest first
pnpm run cache-report <id> --json         # machine-readable summary
```

Read the report as follows:

- **hit** is `cacheReadTokens / (inputTokens + cacheReadTokens + cacheWriteTokens)`
  for that step, the same share the chat stats pill shows.
- **header** marks the first step after a `request/header` record. Its `reason`
  matters: `change` is a real request change, while `series` starts a new
  request series (for example after compaction) and is expected to miss.
- **+n / -n tools** lists the declared tools that appeared or disappeared. Only
  a tool-list difference proves the tool surface changed; `same tool names`
  means the prefix changed for another reason.
- **header+drop** marks the steps where such a transition also dropped cached
  tokens by more than half; **cache drop** marks a drop without a header
  record (provider eviction, TTL, or a concurrent request).

The report is evidence, not a pass/fail gate: it needs a real provider session.
For the deterministic requirement that our own changes preserve the prefix, the
`agent-loop.spec.ts` byte-equality assertions remain the gate.

## Evidence limits

Passing tests do not prove real provider cache hit rates, lower bills, or
end-to-end task success; `pnpm run cache-report` measures hit rates from
existing sessions instead of asserting them. Character-based token estimates are approximate.
There is no published real-task performance benchmark for this release.
Compaction and session storage migration remain host-owned behaviors and need
deployment-specific verification. Additional coverage can be explored with
`pnpm run test:coverage`; it is separate from the required release check.
