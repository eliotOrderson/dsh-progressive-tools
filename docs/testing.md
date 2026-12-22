# Testing and evidence

## Required checks

Run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm run check`, and
`pnpm peers check` before merge or release. `check` covers type checking, lint,
tests, build, and package validation. Skipped cases are the
`ToolsService.executionMode` scheduling assertion (that method moved to the
executor pipeline) and a `run_code` budget case that needs a mounted PTC root.
`ptc.spec.ts` guards that a PTC root's surface and generated SDK are left
unchanged because DSH `0.3.0-rc.4` exposes no public API to enumerate its
bindings. CI runs the check on Node `24.22.3` and `26.13.1`.

## Test boundaries

The suites use the real `AgentLoop`, real scope binding (`createScope` plus
`bindScopeParent`), and the real tool pipeline; they do not mock the registry.
When adding a host-shape scenario, model the scope layering instead of
registering everything globally. The PTC suite mounts the real PTC root and
checks that the plugin leaves its generated SDK unchanged without launching an
interpreter. The tool-web integration suite mounts the real
`@deepseek-ai/dsh-tool-web` plugin in a preset scope with a fake web readiness
service, toggles readiness after the first stable freeze, and checks both the
assembled surface and a dispatched `web_search`. The request suite intercepts
streaming and needs no provider or credentials. `pnpm run baseline` is a
character measurement, not a paid task run. `pnpm run test:coverage` is
available but is separate from the release check.

The browser page suites run the shipped `client.js` against a minimal hook
fixture and fake slot, locale, session, and remote services; they do not render
a real DOM or prove styling in a live profile.

## Manual deployment verification

After installing into a profile, run `dsh --profile <name> --dump-config` and
confirm it contains one `dsh-progressive-tools` row. In a fresh session search
for an exact name, dispatch it, and confirm its normal approval policy applied.
Verify an approval-denied call, malformed arguments, and restoration in a
separate session. Open the right sidebar's Tool selection page, change a
non-fixed tool, confirm another session and the global management page keep
their states, then reset it to global. If the deployment uses PTC, exercise the
real interpreter including cancellation and non-text results.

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

- **hit** is `cacheReadTokens / (inputTokens + cacheReadTokens + cacheWriteTokens)`
  for that step.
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
