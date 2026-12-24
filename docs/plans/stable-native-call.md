# Stable native-call plan

Status: implemented for DSH `0.3.0-rc.4` and `0.3.0-rc.5` with a host package
patch. Their patch target files are identical. The default
`mode: [stable-proxy, native-call]` configuration keeps both the direct-call path and the
dispatcher; a host without the patch is patched on first load when
`autoPatchHost` is true and then requires a restart. With `autoPatchHost: false`,
the host rejects `mode: [stable-proxy, native-call]` at plugin load. `mode: [stable-proxy]`
remains the dispatcher-only fallback and needs no host patch.

## Goal

Let `tool_search` load a schema into conversation history and let the model call
that real tool directly on the next step, while retaining `tool_dispatch` for
the dispatcher route and listing deferred names without loading their
definitions. The request's model-visible tool list must stay unchanged (so the
prefix cache remains stable), and no provider
`toolUpdate`/`tool-addition` may be required.

This is a possession-style execution admission, not DSH's native
`tool-addition` protocol: the request's tool declarations stay unchanged, while
the host admits a search-loaded name at execution time. The README table
compares it with native `tool-addition`. The native route changes the effective
tool set and depends on provider support, so it cannot preserve this mode's
byte-identical request prefix.

## Host constraint

DSH `0.3.0-rc.4` and `0.3.0-rc.5` couple model declaration and execution admission:

- `ToolStep.capture()` snapshots `ctx.tools.getAll(agent)` before each step.
- `systemPrompt.tools()` declares exactly `toolStep.declarations` to the model.
- `ToolsService.execute()` admits only entries declared by that same step; a
  call to any other registered tool fails as `UNKNOWN_TOOL` before
  `tools/pre-execute`, approval, guards, or execution.
- The `system-prompt/assemble` waterfall receives and returns a
  `PromptPresentation` (`sections`, `contexts`, `variables`); `tools` are
  computed outside the waterfall and are not part of its return contract.

Therefore a plugin cannot both keep a tool out of the model-visible tool list
and allow a direct call to it. The existing `stable-proxy` route hides the tool
and exposes a declared `tool_dispatch` proxy. The requested behavior needs a
host change.

## Chosen approach: B plus an installed-package patch

Keep `ToolStep` and the model-visible list untouched. Extend the host's
execution admission with an explicit per-agent allow set:

```ts
ToolsService.setInjected(agent, names): () => void
```

The host patch:

- stores exact names in a `WeakMap` keyed by the agent scope;
- keeps `ToolStep.capture()` and `systemPrompt.tools()` unchanged;
- lets `ToolsService.execute()` use an injected name when the step did not
  declare it;
- resolves an injected tool hidden by the agent's restriction through the
  agent's ancestor scopes and then the global scope;
- returns a disposer that clears a set only when no newer set replaced it.

The patch is in `patches/@deepseek-ai__dsh-tools.stable-direct.patch` and is
wired into this repository's development dependency through `pnpm-workspace.yaml`.
The host patch target table maps the exact `0.3.0-rc.4` and `0.3.0-rc.5`
DSH/dsh-tools pairs to this same diff. A future release whose target files
differ can add a new patch file without changing the selection contract.
This keeps tests running against the same host contract that production needs.
Running this repository's install and test checks does not modify the user's
globally installed DSH. A local patched host copy used for validation is ignored
as `.dsh-patched/`.

`pnpm run patch:host` applies the patch to an installed DSH with one command.
The helper is bundled with the diff library and needs no external `patch`
command. It checks `--root`, then `DSH_ROOT`, `DSH_INSTALL_DIR`, module
resolution of `@deepseek-ai/dsh`, then the legacy shared profile runtime layer
under `$DSH_HOME` (default `~/.dsh`) at
`profiles/node_modules/@deepseek-ai/dsh-tools` (or `@deepseek-ai/dsh`). It
resolves paths without platform-specific PATH probing and without persisting a
temporary path. It validates the DSH and
`@deepseek-ai/dsh-tools` versions, backs up the target files, applies the
parsed unified diff in Node, and verifies the result by checking the applied
state. `--dry-run` checks without writing, `--root <path>` selects an
installation explicitly, and `--force` bypasses the version check. The script
is shipped with the patch file; restart the host after success.

The plugin calls the helper with DSH's profile `installAnchor` when
`mode: [stable-proxy, native-call]`, `autoPatchHost: true` (the default), and the running host
lacks `setInjected`. The anchor identifies the exact running DSH package, so a
fresh global or local install needs no `DSH_ROOT` and no shared
`profiles/node_modules` layer on Linux, macOS, or Windows. `DSH_ROOT` remains
an explicit override; `DSH_INSTALL_DIR`, host module resolution, and the legacy
shared layer are fallbacks when no profile context is available. The plugin
applies the patch and then fails with a restart instruction; after the restart,
direct mode loads. If the host API is already present, the helper is not
called. `autoPatchHost: false` restores manual-only behavior. This path does
not use a pnpm lifecycle script.

## Plugin behavior

- `mode` is an array of `native-call` and/or `stable-proxy`, defaulting to
  `[stable-proxy, native-call]`; the combined modes reproduce the previous
  hybrid behavior. `legacyResults` remains a `stable-proxy`-only output
  envelope.
- The old dynamic mode is removed, together with the dynamic-only activation
  and retention options.
- `tool_dispatch` stays in the stable surface in every mode set; the `native-call`
  discovery prompt points at a deferred name list and offers both direct calls
  and dispatch. The `stable-proxy` fallback keeps its capability summary.
- Every selected `tool_search` match with a full schema (including `repeat`)
  becomes direct-callable. A search may return several; all are added.
- Family siblings marked `name-only` are not direct-callable until an
  exact-name search loads their schema.
- `tool_search` takes only the required `query` and optional `tool_schema` and
  `family`; search always uses configured `maxResults`.
- Skill-granted tools keep their Skill contract and are direct-callable. Skill
  grants are tracked separately and are not themselves recorded in
  `directCallableTools`, which records search-loaded schemas.
- The frozen restriction is unchanged by direct calls. Injected direct-callable
  names are filtered by the current catalog, disabled names, and registry
  reachability.
- The host admission set is synced after a successful search or Skill result,
  on agent preparation, and cleared on agent disposal or plugin unload.
- Direct calls and dispatch use the ordinary tool pipeline, approval policy,
  guard, and result path. Disabled tools stay rejected. Unloaded or unknown
  direct names fail as `UNKNOWN_TOOL`.
- Resume restores direct-callable names from cumulative search metadata
  (`directCallableTools`), including nested presentation metadata.
- Resume restores Skill grants from the recorded Skill calls.
- Same-step discovery and direct call remain unsupported because `ToolStep` is
  captured at step start.
- PTC root registries remain unsupported and unchanged.

## Tests

- Config validation rejects incompatible combinations and a host without
  `setInjected`.
- Native-call mode keeps `tool_dispatch`, lists deferred names in the system
  prompt, and offers both direct calls and dispatch.
- Search with multiple full matches makes all of them callable; name-only family
  siblings and disabled tools stay rejected.
- Skill-bound tools become callable without a search, and discovered tools can
  be dispatched through the same native-call execution path.
- Direct calls resolve tools registered in ancestor scopes.
- Resume restores direct-callable names from search metadata.
- The host patch helper applies, verifies, backs up, and re-runs idempotently
  against a temporary unpatched host package.
- Load-time auto patching applies the patch, refuses direct mode until restart,
  honors `autoPatchHost: false`, and leaves the host untouched when the API is
  already loaded.
- Agent-loop integration asserts the model-visible tool list and system prompt
  stay byte-identical across `tool_search` and a direct call on the next step.
- Existing stable-proxy, request-prefix, and routing-guard suites stay covered
  through explicit fallback fixtures. The config tests also pin the mode-array
  default and the dispatcher-only fallback.

## Risks and limits

- The host patch changes execution admission, not model declarations. A caller
  that relies on `ToolStep` for authorization or auditing must account for the
  injected set; the plugin still applies its own guard and disabled-tool checks.
- The host patch is version-specific. A DSH upgrade requires rechecking and
  reapplying it until the host provides an equivalent API.
- The injected set is in-memory and per-process. Resume reconstructs it from
  session metadata.
- When `mode: [stable-proxy, native-call]` first loads on an unpatched host, automatic patching writes
  the globally installed DSH package while the host is running. The patched
  module only takes effect after a restart. Use `autoPatchHost: false` for a
  read-only host installation; patch application failures are reported with the
  host API requirement and do not unlock direct calls.
- Same-step discovery and direct execution and PTC root support remain out of
  scope.
