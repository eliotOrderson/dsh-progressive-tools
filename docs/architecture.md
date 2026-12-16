# Architecture

## Runtime baseline

The checkout targets host `0.2.2-rc.5` and pins its core peers exactly. Calls
use `ToolCallId`; replay reads `session.snapshotEvents()`. Host schemas may carry
`deferLoading`, but this plugin narrows the agent-scoped view with
`tools.restrict()` instead of relying on provider-native deferred content
blocks: a route without tool updates would materialize the flag and send the
whole schema.

## Invariants

1. The first `AgentLoop` request already carries the small surface.
2. Discovery never changes the top-level tool list, the system text, or the
   generated Code Mode SDK for an unchanged composition.
3. Deferred calls traverse the complete DSH execution pipeline (approval,
   guards, validation, timeout, result policy).
4. A caller cannot bypass discovery by naming a hidden tool directly.
5. A name in `disabledTools` leaves the direct surface and the deferred catalog;
   fixed and agent-scope names are exempt because neither can be fully hidden.
6. A per-session choice overlays the same rules for one agent only; it never
   edits global configuration, leaks into another session, or overrides a fixed
   or agent-scope tool.

Only public Harness extension points are used: `ctx.systemPrompt.section()`,
the `system-prompt/assemble` waterfall, `ctx.tools.restrict()`,
`ctx.tools.register()`, `ctx.tools.guard()`, `ToolExecutionPipeline`,
`tools/result`, `tools/change`, `agent/created`, `agent/disposed`, and Cordis
effects for cleanup.

## Request projection

DSH assembles sections and schemas before `agent/pre-step`. On the first
assembly for one agent the plugin freezes that session's stable name set:
`tool_search`, `tool_dispatch`, `alwaysVisible` matches that exist at that
moment minus `disabledTools`, and the reserved `run_code` transport when the
host exposes it. Autoload promotion and profile patterns are applied before the
disabled exclusion, so neither can re-enable a disabled name.

The registry keeps every tool executable in process. The agent-scoped
restriction admits only the stable names, so the host's prompt provider and the
step's tool admission see the small surface while dispatch resolves a deferred
definition from the registry. Tools registered in the agent's own scope cannot
be restricted away, so they are always part of the stable surface and never
enter the deferred catalog. In Code Mode and `both` mode the `tools:sdk`
section is regenerated from the same names.

The global direct candidate set never grows after the first assembly.
`tools/change` marks the catalog dirty and the next prepare rebuilds the
searchable catalog (from the unrestricted view), so a newly installed tool is
discoverable in the same session without altering its prefix. An explicit
per-session choice is the exception that may promote a currently registered
restrictable tool for that agent. The managed set also excludes
`disabledTools`, so a disabled name is absent from search and `status`. A global
disabled-only edit reuses the frozen surface candidates and filters out the new
names; the stable-set derivation does not re-scan the live registry, so that
edit does not make a tool registered after the first assembly directly visible
on its own. The capability summary stays frozen across that edit unless a family
appears or disappears. A deliberate composition
change may alter the prefix once.

`deferToolGuidance` removes a prompt section only when its name is an exact
hidden-tool slot (`tool:<name>` or `tool:<name>:...`). A disabled tool's slot is
removed regardless of that option; folding it into the search guidance would
leave instructions for a tool that can never be searched.

Per-session choices are applied after the global base is computed. The runtime
folds the session's complete choice records into exact-name overrides and feeds
them to the shared surface resolver: **enabled** promotes a currently registered
restrictable name to the direct surface, **deferred** removes it from the
direct surface while keeping it in the catalog where configured, and **disabled**
removes it from every model-facing path. Fixed plugin tools and agent-scope names
are ignored. The global base still drives every unoverridden name, so a live
global edit reaches the agent unless that name has a session choice. The global
candidate freeze still keeps unoverridden tools registered after the first
assembly in the catalog. Changing a session choice rebuilds that agent's
restriction and catalog, and may change its prefix once, without touching another
agent. The same overlay is applied to the dynamic-mode base.

Choices are stored as plugin-owned ignorable records in the session log; a
write appends the complete canonical list. Resume folds the log, and forks copy
the records present at the fork point. Removing the plugin leaves the records
inert and the session falls back to global rules. The `progressiveToolOverrides`
projection exposes the same folded state to the browser without including it in
session summaries.

## Discovery

The discovery prompt and the `tool_search` description make one action
mandatory before an uncertain answer: when a request is unclear, uses an
unfamiliar term, or names a system, service, device, host, account, repository,
database, app, or other resource that no visible tool covers, the model
inspects the deferred catalog with the request's own nouns instead of guessing,
claiming the capability is missing, or asking the user to enable a tool. A
first query that matches nothing is retried once with a short English
equivalent; `status` remains the browse path. This is a prompt-level trigger,
not a guarantee: the catalog still hides member names, so a request whose nouns
match no family description depends on the model actually searching.

The catalog keeps detached model-facing definitions in process memory. Search
operates on individual tools: name, description, nested parameter keys,
constants, enums, and family metadata. Ranking combines exact-name and
word-boundary contained-label bonuses with a deterministic BM25-style lexical
score. Common function words are dropped from tool queries, and a built-in alias table maps
Chinese phrases and common English paraphrases to the vocabulary tool authors
use before scoring. CJK text is additionally tokenized into character bigrams. An identifier query with no
catalog name hit returns nothing instead of filling `maxResults` from shared
tokens.

Uppercase abbreviations such as `US`, `IT`, and `ME` resolve by name; their
lowercase forms are pronouns and match nothing. Dotted or separator variants
(`U.S.`, `u_s`) are treated as ordinary text rather than abbreviations.

A search returns at most `maxResults` exact definitions and stops at
`maxResultCharacters`; schemas are never cut. One oversized definition is
returned whole with `budget.singleDefinitionExceedsBudget`. The budget is
measured on the serialized value, while the model-facing text is smaller and
may add a `schema:` line when a signature alone would mislead. Each family
member table appears once. `schema` means the parameters are in the result;
`name-only` means the sibling is dispatchable or loadable by an exact-name
search; `skill` means a configured Skill supplies the contract. The whole
family is discovered unless `familyDiscovery` is `matched`.

`status` lists every deferred family with member names; a family whose id is its
only member's name is rendered once, because the family line already names that
member. It is browse-only by default; `statusGrantsDiscovery` turns it into a
catalog-wide grant. A
successful `tools/result` commits the returned names to the agent's discovered
set; failed or invalid searches do not mutate state. A disabled name is absent
from both paths, and an exact-name search returns an empty result instead of a
"disabled" hint, so the model learns nothing about the hidden tool.

## Dispatch

`tool_dispatch` requires `tool` to hold an exact discovered name and takes an
optional JSON object in `arguments` (omitted means `{}`). A disabled name is
not a member of the catalog, so the membership check rejects it before any
pipeline work; an already visible fixed or agent-scope name is not subject to
the list. A call wrapped as
`{"tool": "tool_dispatch", "arguments": {...}}` is unwrapped before resolution.
Resolution walks the agent view, then each ancestor scope (where agent presets
mount most tool plugins), then the global registry:

```text
tool_dispatch root execution
      ├── check catalog membership and discovery state
      ├── preserve agent, rootCallId, signal, and arguments
      └── ctx.tools.execute(real tool, parent = dispatcher token)
                         ├── pre-execute / approval
                         ├── monotonic guards
                         ├── timeout and retry wrappers
                         ├── original schema validation and body
                         ├── post-execute and finalization
                         └── tools/result
```

Nested contexts and the turn-conclusion marker are ferried back to the outer
result. The outer rendering uses the real tool's finalized content. The default
program value is `dsh-progressive-tools/dispatch-v2`: `{ protocol, tool, value }`;
rendered content is not copied into it, so returning the whole object does not
repeat the body. `legacyResults` restores `dispatch-v1` with `content`. Nested
failures keep the real tool's structured error code, and parallel scheduling is
delegated to the target tool's own classifier.

The nested execution is durably recorded with the host's log-only PTC pair:
`tool/ptc-dispatch-start` before the target pipeline begins, then
`tool/ptc-dispatch` with the settled content, presentation meta, and structured
error afterward. The target schema is forwarded to the inner pipeline, and the
settled copy runs through the host `tools/ptc-dispatch-log` waterfall so
spill-policy retention and other listeners shape only the durable log copy; a
throwing listener falls back to the raw content. For these synthesized records
the waterfall payload's `exec` is the outer `tool_dispatch` execution, which is
not a `run_code` call. `subCallId` is the nested execution id
(`<outerCallId>:dispatch`) that tools such as `exit_plan_mode` expose to review
UI. These records never enter model history; they let client projections that
understand nested host calls find the target's plan or image view without
relying on the outer dispatcher result alone.

`resultBudget` applies to a direct `tool_dispatch` rendering; a dispatch nested
under `run_code` keeps the target rendering, and the outer `run_code` model text
is replaced once in `tools/post-execute`. The program value is never truncated.

## Routing guard

A monotonic `ctx.tools.guard()` allows stable direct names, denies a disabled
name that is not on the stable surface, denies deferred direct names, allows a
nested execution whose parent token belongs to `tool_dispatch`, and lets
descendants inherit that authorization for that execution tree. Tokens are registry-minted, so a caller cannot manufacture the
parent capability; they are removed on result and cleanup. The guard prepares
state on demand, so a call before the first assembly is still classified. It is
a routing invariant, not an authorization boundary for the underlying
capability.

## Cache behavior

```text
request 1: stable tools + stable system + user history
request 2: stable tools + stable system + prior history + search result
request 3: stable tools + stable system + prior history + dispatch result
```

Only history grows. `agent-loop.spec.ts` captures actual `GenerateOptions` and
asserts first-request surface and post-search byte equality. Config edits,
stable-tool changes, definition changes, or replaced system sections are
composition changes and may reset the prefix once.

## Search rendering and resume

Model-facing search content is compact plain text: one signature line per
match, the description flattened to one line (cut at its first sentence when it
exceeds 140 characters, with common abbreviations left alone), and a family
line. When a flat signature would hide nested structure or a constrained
scalar such as `pattern` or `format`, a `schema:` line carries the canonical
parameters; `reload: true` forces it for every match. The canonical value keeps
the JSON envelope.

A repeated search returns `loaded: "repeat"` as a signature only when an
earlier search result still on the model-visible surface recorded that
definition's id in its presentation metadata, and only while that result's body
is intact. A compacted-away result, a pruner rewrite, and a nested `run_code`
search never mark a definition visible, so the schema is sent again. Ids embed
a per-agent salt, so a tool description or tool output cannot forge one; the
salt is process-local, so a plugin reload re-sends each definition once.

Discovery state is asymmetric: the default search value
(`dsh-progressive-tools/v3`) omits the cumulative name list, and presentation
metadata (never model-visible) carries it with `omittedDefinitionTokens`.
Replay prefers that metadata, unions per-call increments, and also reads old v2
records, content wrapped in older `tool-result` blocks, and historical
`tool/code-dispatch` events. Nested Code Mode calls carry the same metadata on
`tool/ptc-dispatch`. A replayed `status` restores the catalog-listing grant.
Discovered names survive registry refreshes; dispatch validates catalog
membership at call time.

## Dynamic compatibility mode

`mode: dynamic` keeps the v0.1 family activation design for deployments that
need provider-native definitions after search. Its lifecycle is corrected:
initial restriction at `agent/created`, expiry reconciled at
`agent/inbox/claimed`, successful search/skill results reinstall the
restriction immediately, and the assembly filters the current assembly and
regenerates Code Mode SDK text from the same set. `disabledTools` is excluded
from the managed catalog and from eager names; scope-local tools cannot be
hidden. Per-session choices overlay the same base with the same exact-name
rules. Changing families changes the tool prefix and reduces cache reuse.

## Cleanup and browser surfaces

Registrations, the prompt section, listeners, the guard, and restrictions are
Cordis-owned effects. Agent disposal removes its state; plugin unload lifts all
restrictions and clears authorization tokens. Session choice records are
session-owned, so they remain after plugin unload and are ignored until the
plugin is mounted again.

The browser half is a client bundle (`./client`, declared through `dsh.client`).
It registers the global management page into `plugins.bundle.config`, keyed by
the package name, and a right-sidebar tab type plus the corresponding
`sidebar.right.pane.tab` body for per-session tool selection. Its guide entry
opens the tab directly. The selected tab is bound to its session identity, and
the page subscribes to the session projection for live updates.

The Host half exposes the global catalog and write methods
`progressiveTools/catalog`, `progressiveTools/setVisible`, and
`progressiveTools/setTools`, plus the session-scoped
`progressiveTools/sessionCatalog`, `progressiveTools/setSessionTool`, and
`progressiveTools/clearSessionTools`. Global catalogs project every scope in
each live agent's chain plus the resolved patterns, disabled names, the fixed
reason for each row, and the shared group metadata. Their writes go through
`ctx.configEditor.edit()`, the same path every plugin page uses.
`alwaysVisible` and `disabledTools` are volatile, so a saved list is committed
into the running fiber, and `apply` re-reads both on each request without
restarting the plugin. Session catalogs resolve the live agent or resume it
through `sessionController`, compute the global baseline and effective states,
and expose the same group metadata and browser search index. Session writes
validate the session, name, fixed status, and state, serialize per session, and
append complete choice records through the shared override store.

## Module layout

Sources are grouped by domain. `src/index.ts` is only the plugin entry point:
the public exports, `name`/`inject`, and `apply(ctx, input)`, which forwards to
`install(ctx, input)`.

| Folder | Responsibility |
| --- | --- |
| `shared/` | Dependency-free wildcard matching, surface selection, per-session overlay, and search-index hydration used by both halves; host-side tool classification |
| `config/` | Config schema and resolution, defaults, stable-surface rules |
| `types/` | Shared interfaces: catalog, config, and protocol values |
| `catalog/` | Tokenization, catalog construction, family and tool search |
| `protocol/` | Host event and result parsing, projections, protocol constants and schemas |
| `runtime/` | Per-agent state, restriction, dispatch, result shaping, prompt, registrations, events, install |
| `session/` | Durable per-session choice records, folding, the runtime store, and the client-visible projection |
| `render/` | Model-facing text: one-lining, truncation, and search-result rendering |
| `host/` | Remote surface for the global management page and the per-session tool page |
| `eval/` | Local cost and size accounting, offline experiment summaries |
| `ui/` | Client ES modules for both browser pages; the root `client.js` is an esbuild bundle of them |

Imports flow one way:

```text
types <- config <- catalog <- {protocol, render, host} <- runtime <- index
shared is a leaf imported by config, runtime, host, session, and the client
bundle; it imports only its own modules. session depends on the session services and shared
rules. eval depends only on types, catalog, and its own modules. The client is
bundled separately.
```

`runtime/install.ts` builds the `Runtime` object that every runtime module
receives, so the closures that used to live inside `apply` are fields instead of
module-level state. The two remaining module-level stores are documented where
they live: the lazily resolved SDK renderer cache in `runtime/prompt.ts` and the
per-agent result stores in `runtime/result-budget.ts`.

`client.js` at the repository root is an esbuild bundle of `src/ui/entry.js`,
produced by `scripts/build-client.mjs` as a CommonJS factory with React kept
external and the output minified and tree-shaken. Edit the modules and run
`pnpm run build:client`; `pnpm run check` includes `check:client`, which fails
when the artifact is stale. The host computes tool groups with
`src/shared/classify.ts`, and both browser pages consume the snapshot's `group`
and `groups` fields instead of keeping a second classification table. If an older
Host omits those fields, the page puts the deferred tools in one plugin group so
they stay actionable; restarting the Host restores the normal grouping.
