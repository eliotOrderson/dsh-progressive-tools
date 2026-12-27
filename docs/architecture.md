# Architecture

Goals, terminology, and invariants live in
[requirements](./requirements.md); configuration options live in
[configuration](./configuration.md).

## Runtime baseline

The plugin supports host `0.3.0-rc.4` and `0.3.0-rc.5` through `engines.dsh`
and matching core peer ranges; development resolution uses `0.3.0-rc.5`. Calls
use `ToolCallId`; replay reads `session.snapshotEvents()`. Host schemas may carry
`deferLoading`, but this plugin narrows the agent-scoped view with
`tools.restrict()` instead of relying on provider-native deferred content
blocks: a route without tool updates would materialize the flag and send the
whole schema.

The plugin requires a native root registry. A PTC root registry exposes only
`run_code` through `ctx.tools.getAll()`/`get()` and offers no public API for
its program bindings, so the plugin detects that root and leaves its tool
surface and generated SDK unchanged.

The plugin uses public Harness extension points for its model, prompt,
tool-surface, and lifecycle integration: `ctx.systemPrompt.section()`, the
`system-prompt/assemble` waterfall, `ctx.tools.restrict()`,
`ctx.tools.register()`, `ctx.tools.guard()`, `ToolExecutionPipeline`,
`tools/result`, `tools/change`, `agent/created`, `agent/disposed`, and Cordis
effects for cleanup.

Direct calls, enabled by default because the default mode set includes
`native-call`, additionally use
`ToolsService.setInjected` from the bundled host patch.
The stock `0.3.0-rc.4` and `0.3.0-rc.5` hosts do not expose this API. When
direct calls need
it, the plugin applies the bundled patch at load to the DSH package named by
the profile's `installAnchor` if `autoPatchHost` is true, then requires a
restart; with `autoPatchHost: false` it rejects the mode until the host is
patched manually.

The bundled host patch is selected by exact DSH and dsh-tools version pairs.
`0.3.0-rc.4` and `0.3.0-rc.5` share the same version-neutral diff. A future
release whose target files differ gets its own patch file and target-table
entry. An unrecognized pair fails before any host file is written unless
`--force` is used, which selects the latest known patch. A host already carrying
the bundled v1 or marker-2 stable-direct patch is migrated by reversing that
legacy patch, verifying the current patch against the recovered originals, and
backing up those originals before writing the current contract. A host that
matches no bundled legacy patch is refused instead of guessing.

## Request projection

DSH assembles sections and schemas before `agent/pre-step`. On the first
assembly for one agent the plugin freezes that session's stable name set:
`tool_search`, `tool_dispatch`, `alwaysVisible` matches that exist at that
moment minus `disabledTools`, and the reserved `run_code` transport when the
host exposes it. Autoload promotion and profile
patterns are applied before the disabled exclusion, so neither can re-enable a
disabled name.

The registry keeps every tool executable in process. The agent-scoped
restriction admits only the stable names, so the host's prompt provider and the
step's tool admission see the small surface while dispatch resolves a deferred
definition from the registry. Tools registered in the agent's own scope cannot
be restricted away, so they are always part of the stable surface and never
enter the deferred catalog. The `tools:sdk` section is regenerated from the
enumerable definitions with the active PTC runtime's program format; a PTC
root itself is left untouched because its bindings are not enumerable.

The global direct candidate set never grows after the first assembly. An exact
`alwaysVisible` name that an inherited inclusion offers but has not yet admitted
to this Agent is kept in the frozen candidate set, so it appears when the
inclusion makes it ready; a tool registered after the freeze is still
catalog-only.
`tools/change` marks the catalog dirty and the next prepare rebuilds the
searchable catalog from the unrestricted view, so a newly installed tool is
discoverable in the same session without altering its prefix. The prepare step
also compares the Agent-visible set from the unrestricted view with the set
observed by the last rebuild. `AgentToolRegistry.set()` changes one Agent's
visibility without emitting `tools/change`; this comparison catches provider
readiness toggles, so a hidden tool leaves the catalog and an available tool
enters it. A stable name that becomes hidden is denied by the guard with an
unavailable error instead of reaching the host. An explicit
per-session choice is the exception that may promote a currently registered
restrictable tool for that agent. The managed set also excludes
`disabledTools`; a disabled name is absent from search. A
disabled-only edit reuses the frozen surface candidates and filters out the new
names; the stable-set derivation does not re-scan the live registry. The
With only `stable-proxy` enabled, the capability summary stays frozen across
that edit unless its family or member set changes. A deliberate composition
change may alter the prefix once. When `native-call` is enabled, the deferred
name list is rebuilt from the same catalog, so a membership change appears on
the next assembly while an unchanged composition keeps it byte-stable.

`deferToolGuidance` removes a prompt section only when its name is an exact
hidden-tool slot (`tool:<name>` or `tool:<name>:...`). A disabled tool's slot is
removed regardless of that option.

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
agent.

Choices are stored as plugin-owned ignorable records in the session log; a
write appends the complete canonical list. Resume folds the log, and forks copy
the records present at the fork point. Removing the plugin leaves the records
inert and the session falls back to global rules. The `progressiveToolOverrides`
projection exposes the same folded state to the browser without including it in
session summaries.

## Discovery

The discovery prompt points at the deferred tool name list and instructs the
model to use an exact listed name when it knows one, otherwise task-oriented
keywords, rather than guessing or claiming the capability is missing. The
`tool_search` description carries the same exact-name-first rule. The prompt
then names the next step: a direct call or the dispatcher when `native-call` is
enabled, or the dispatcher alone when only `stable-proxy` is enabled. The name
list stays static for an unchanged composition.
A first query that matches nothing is retried once with a short English
equivalent. This is a prompt-level trigger, not a guarantee.

The catalog keeps detached model-facing definitions in process memory. Search
operates on individual tools: name, description, nested parameter keys,
constants, enums, and family metadata. Ranking combines exact-name and
word-boundary contained-label bonuses with a deterministic BM25-style lexical
score. Common function words are dropped from tool queries, and a built-in alias
table maps Chinese phrases and common English paraphrases to tool vocabulary
before scoring. CJK text is tokenized into character bigrams. An
identifier-shaped query with no catalog name hit returns nothing instead of
filling `maxResults` from shared tokens.

A search returns at most `maxResults` exact definitions and stops at
`maxResultCharacters`; schemas are never cut. One oversized definition is
returned whole with `budget.singleDefinitionExceedsBudget`. The budget follows
the serialized value, excluding family tables when those are hidden, while the
model-facing text is compact plain text: one signature per match plus flat path
rows for nested structure, with no JSON schema. Each family member table
appears once and is shown only when requested. `schema` means the parameters are
in the result; `name-only` means the sibling is dispatchable or loadable by an
exact-name search; `skill` means a configured Skill supplies the contract. The
whole family is discovered unless `familyDiscovery` is `matched`.

When `native-call` is enabled, the selected full matches (including repeats)
also become direct-callable names. A `name-only` sibling becomes callable only
after an exact-name search loads its schema, and a `skill` contract comes from
its configured Skill binding.

A successful `tools/result` commits the returned names to the agent's
discovered set; failed or invalid searches do not mutate state. A disabled name
is absent from both paths, and an exact-name search returns an empty result
instead of a "disabled" hint.

## Dispatch

`tool_dispatch` is registered in every mode set; when `native-call` is enabled, it is the explicit
alternative to a direct call of a loaded schema. It requires `tool` to hold an
exact discovered name and takes an
optional JSON object in `arguments` (omitted means `{}`). A disabled name is not
a member of the catalog, so the membership check rejects it before any pipeline
work; an already visible fixed or agent-scope name is not subject to the list.
A call wrapped as `{"tool": "tool_dispatch", "arguments": {...}}` is unwrapped
before resolution. Resolution lifts the plugin's stable restriction and reads
the Agent's current view, which includes per-Agent registries mounted in
ancestor scopes as well as the global registry.

The dispatcher preserves the agent, `rootCallId`, signal, and arguments, then
calls `ctx.tools.execute(real tool, parent = dispatcher token)`. The target
runs through pre-execute/approval, monotonic guards, timeout and retry wrappers,
schema validation, the tool body, post-execute and finalization, and
`tools/result`. Nested contexts and the turn-conclusion marker are ferried back
to the outer result. The outer rendering uses the real tool's finalized content.
The default program value is `dsh-progressive-tools/dispatch-v2`:
`{ protocol, tool, value }`; rendered content is not copied into it, so
returning the whole object does not repeat the body. `legacyResults` restores
`dispatch-v1` with `content`. Nested failures keep the real tool's structured
error code, and parallel scheduling is delegated to the target tool's own
classifier.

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

## Direct calls

The default mode set, `[stable-proxy, native-call]`, enables both modes; together
they reproduce the previous hybrid behavior. It keeps `tool_dispatch` and its
discovery prompt offers both direct calls and dispatch; the system prompt lists
deferred names without loading their definitions. A configuration with only
`stable-proxy` keeps the dispatcher-only fallback and its capability summary.
This is a possession-style execution
admission, not DSH's native `tool-addition` protocol. `ToolStep.capture()` and
`systemPrompt.tools()` remain unchanged, so the request's model-visible tool
list stays byte-stable; the loaded schema appears only in the append-only
search result.

The host contract is `ToolsService.setInjected(agent, names)`. The plugin lifts
its stable restriction while syncing, so the host resolves each name from the
Agent's current view, stores the definition, and reports the resolved names on
the returned disposer; `ToolsService.execute()` returns that definition when the
step did not declare it. This includes per-Agent registries mounted in an
ancestor scope, not only the global registry. The returned disposer clears the
stored definitions only when no newer set replaced them. The plugin syncs the
set after a successful search or Skill result, during agent preparation, and
clears it on agent disposal or plugin unload. It keeps only names that are
currently direct-callable, catalog members, not disabled, and actually resolved
by the host. A catalog rebuild refreshes the stored definitions when a name's
definition identity changes, without re-injecting equivalent objects on every
prepare.

The routing guard admits a loaded direct-call grant after the ordinary
pre-execute policy; disabled names remain rejected. Same-step discovery and a
direct call are unsupported because the step's declaration snapshot is fixed
before the search executes. PTC root registries are unchanged and unsupported
for direct calls. The host patch and its verification coverage live in
`patches/` and `tests/host-patch.spec.ts`.

## Routing guard

A monotonic `ctx.tools.guard()` allows names on the frozen stable surface, denies
a disabled name that is not on the stable surface, denies deferred direct names,
and, when `native-call` is enabled, admits a name with a loaded direct-call
grant. The
dispatcher is itself on the frozen surface and reaches deferred targets through
its approval-recorded nested pipeline. It allows a
nested execution whose parent token belongs to `tool_dispatch`, and lets
descendants inherit that authorization for that execution tree. Tokens are
registry-minted, so a caller cannot manufacture the parent capability; they are
removed on result and cleanup. The guard prepares state on demand, so a call
before the first assembly is still classified. It is a routing invariant, not an
authorization boundary for the underlying capability.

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
match and the description flattened to one line (cut at its first sentence when
it exceeds 140 characters, with common abbreviations left alone). Nested
parameter structure is flattened to indented path rows such as
`options.limit: integer`; scalars with constraints show those constraints.
There is no JSON schema line. Parameter descriptions are omitted by default;
`tool_schema: true` adds a description to every parameter row and forces a full
definition even when it would otherwise repeat. Family lines and their marker
legend are omitted unless `family: true`. The canonical value keeps the JSON
envelope.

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
In direct mode the same metadata also carries `directCallableTools`, the
cumulative search-loaded direct-call grant set. Skill grants are tracked
separately and are replayed from recorded Skill calls; `directCallableTools`
records only schemas loaded by search.
Replay prefers that metadata, unions per-call increments, and also reads old v2
records, content wrapped in older `tool-result` blocks, and historical
`tool/code-dispatch` events. Nested Code Mode calls carry the same metadata on
`tool/ptc-dispatch`. Discovered names survive registry refreshes; dispatch validates catalog
membership at call time.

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
reason for each row, the shared group metadata, and a JSON-safe search index
for the page's tool search. Writes go through
`ctx.configEditor.edit()`. `alwaysVisible` and `disabledTools` are volatile, so
a saved list is committed into the running fiber and `apply` re-reads both on
each request without restarting the plugin. Session catalogs resolve the live
agent or resume it through `sessionController`, compute the global baseline and
effective states, and expose the same group metadata and browser search index.
Session writes validate the session, name, fixed status, and state, serialize
per session, and append complete choice records through the shared override
store.

## Module layout

`src/index.ts` contains only public exports, `name`/`inject`, and `apply`, which
forwards to `install`.

| Folder | Responsibility |
| --- | --- |
| `shared/` | Dependency-free wildcard matching, surface selection, session overlay, search-index hydration, host-side classification |
| `config/` | Config schema and resolution, defaults, stable-surface rules |
| `types/` | Catalog, config, and protocol interfaces |
| `catalog/` | Tokenization, catalog construction, family and tool search |
| `protocol/` | Event and result parsing, projections, protocol schemas |
| `runtime/` | Per-agent state, restriction, dispatch, result shaping, prompt, registrations, events, install |
| `session/` | Durable choice records, folding, runtime store, client-visible projection |
| `render/` | Model-facing text: one-lining, truncation, search-result rendering |
| `host/` | Remote surface for the global and per-session tool pages |
| `eval/` | Local cost and size accounting, offline experiment summaries |
| `ui/` | Client ES modules for both browser pages; `client.js` is their esbuild bundle |

`runtime/install.ts` builds the `Runtime` object that every runtime module
receives. The remaining module-level stores are the lazily resolved SDK renderer
cache in `runtime/prompt.ts` and the per-agent result stores in
`runtime/result-budget.ts`.

`client.js` at the repository root is an esbuild bundle of `src/ui/entry.js`,
produced by `scripts/build-client.mjs` as a CommonJS factory with React kept
external and output minified and tree-shaken. `pnpm run check` includes
`check:client`, which fails when the artifact is stale. Both browser pages
consume the snapshot's `group` and `groups` fields from
`src/shared/classify.ts` instead of keeping a second classification table. If an
older Host omits those fields, the page puts deferred tools in one plugin group
so they stay actionable; restarting the Host restores normal grouping.
