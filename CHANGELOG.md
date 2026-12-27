# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.13.2] - 2026-12-27

### Fixed

- Migrate hosts patched by 0.13.0 or earlier automatically. The load path and
  `pnpm run patch:host` now reverse the bundled v1 or marker-2 stable-direct
  patch, verify the current patch against the recovered originals, back up
  those originals, and write the current contract instead of refusing to load.
  A host that matches no bundled legacy patch still requires the documented
  manual restore.

## [0.13.1] - 2026-12-26

### Changed

- The stable-direct host patch now carries contract version 3
  (`stableDirectVersion`). A host with the v1 or marker-2 patch is refused
  instead of silently using the old admission semantics; restore the original
  files from its `.stable-direct-backup-*` directory, restart DSH, and apply the
  current patch.

### Fixed

- Rebuild the deferred catalog when an Agent's visible tools change without a
  `tools/change` event, such as a provider-readiness toggle. A deferred tool
  that the host stops resolving for that Agent is removed from search and
  dispatch, and a previously granted direct call or stable name returns a clear
  unavailable error instead of failing later with an unknown-tool error; the
  tool becomes discoverable again when the Agent's registry makes it visible.
- Resolve injected direct-call definitions from the Agent's current view when
  admission is granted, so per-Agent registries mounted in an ancestor scope
  (including provider-gated web tools) can be called directly or dispatched
  after discovery. The host patch stores resolved definitions rather than
  resolving names later through ancestor scopes. The plugin refreshes stored
  definitions when a catalog rebuild changes the same name's definition and
  ignores names the host did not resolve, so a silent host failure is retried
  instead of being recorded as admitted.

## [0.13.0] - 2026-12-24

### Added

- Native-call behavior in the default mode set (`mode: [stable-proxy, native-call]`):
  `tool_search` loads a full definition and the model calls that tool directly on
  the next step while the model-visible tool declarations stay unchanged. The
  system prompt lists deferred tool names without loading their schemas, and
  the mode set keeps `tool_dispatch` alongside direct calls. Name-only siblings
  still need an exact-name search before direct calls, and direct-callable names
  restore from session metadata. This path requires a host exposing
  `ToolsService.setInjected`; the version-neutral patch is in
  `patches/@deepseek-ai__dsh-tools.stable-direct.patch`.
- A pure-Node host patch helper (`pnpm run patch:host`) that locates the
  installed host through `--root`, `DSH_ROOT`, `DSH_INSTALL_DIR`,
  `@deepseek-ai/dsh` module resolution, or the legacy `$DSH_HOME` (default
  `~/.dsh`) profile shared layer, validates the exact DSH/dsh-tools version
  pair, backs up the
  patched files, applies the unified diff with the `diff` library, and verifies
  it. No external `patch` command or Windows PATH probing is required.
  `--dry-run`, `--root`, and `--force` are available.
- Load-time host patching (`autoPatchHost`, default true): when direct calls
  need `ToolsService.setInjected` and the running host lacks it, the plugin
  applies the bundled host patch and requires a DSH restart. No separate patch
  download or terminal command is needed. Set `autoPatchHost: false` to keep
  the host files untouched and use the manual helper. Runtime discovery uses
  DSH's profile `installAnchor`, so a fresh global or local install on Linux,
  macOS, or Windows requires neither `DSH_ROOT` nor a shared
  `profiles/node_modules` layer. `DSH_ROOT` remains an override; module
  resolution, `DSH_INSTALL_DIR`, and the legacy shared layer are fallbacks.

### Changed

- The plugin supports DSH `0.3.0-rc.4` and `0.3.0-rc.5` through `engines.dsh`
  and matching core peer ranges; development dependencies use `0.3.0-rc.5`.
  The version-neutral host patch target table covers both releases; an
  unknown version pair fails unless `--force` selects the latest known patch.
- **Breaking:** `mode` is now an array of one or both supported modes, defaulting
  to `[stable-proxy, native-call]`; both enabled together reproduce the previous
  hybrid behavior. Scalar mode strings and the earlier `hybrid` and
  `direct-calls` names are rejected. `mode: [stable-proxy]` remains the
  dispatcher-only fallback with `tool_dispatch` and the capability summary as
  its only route.
- **Breaking:** `mode: dynamic` and its runtime, state, and tests are removed.
  The dynamic-only `activationGroupLimit`, `maxActiveGroups`,
  `maxActiveToolTokens`, and `retentionTurns` options are removed, and old v1
  activation snapshots are no longer replayed.
- `legacyResults: true` fails configuration when the mode set includes
  `native-call`; use `mode: [stable-proxy]` for that output envelope.
  `requireDiscovery: false` now works in every mode because `native-call`
  retains the dispatcher.
- **Breaking:** `tool_search` now accepts only the required `query` plus the
  optional `tool_schema` and `family` switches. The `action` parameter, the
  `status` listing, the `max_results` parameter, and the `statusGrantsDiscovery`
  option are removed; search uses the configured `maxResults`. Result values
  keep `action: 'search'` for the existing v2/v3 envelopes. The system prompt
  name list and family rows cover browsing.
- Search results now flatten parameter structure into indented `path: type`
  rows and never print a JSON schema. Parameter descriptions are opt-in via
  `tool_schema: true`, which also forces a full definition when the match would
  otherwise repeat; family rows are opt-in via `family: true`. Both default to
  false.
- The README contrasts the direct-call execution admission with DSH's native
  `tool-addition` protocol.

### Fixed

- Repeated searches no longer duplicate entries in `directCallableTools`.
- The `native-call` discovery prompt now leads with exact deferred names from
  the system name list, falls back to capability keywords, and keeps only one
  copy of the discovery policy.

## [0.12.1] - 2026-12-23

### Fixed

- A provider-gated tool such as `web_search` is allowed in advance when its
  exact `alwaysVisible` name is offered by an inherited inclusion at the first
  stable freeze. It now appears when the provider admits it to the Agent
  instead of staying hidden after a restart. A tool registered after the
  freeze still enters the deferred catalog only.

## [0.12.0] - 2026-12-22

### Changed

- The frozen capability summary now lists each deferred family with its member
  tool names instead of the family description; a single-member family whose id
  already names its only tool (including a namespaced id such as
  `auto:workflow`) is listed bare. Full definitions still load on demand via
  search, so the summary stays a compact routing map. When the summary exceeds
  its character budget it falls back to whole class ids and then drops whole
  class lines with a count; names are never cut in half. Member names are
  sorted, and a disabled edit refreshes the summary when a family member is
  removed or added.
- The discovery prompt no longer repeats the search mechanics, retry, status,
  and result-shape guidance already carried by the `tool_search` and
  `tool_dispatch` schemas; it keeps the trigger, policy, family, and skill
  guidance. The same coupling stays covered by the tool-description assertions.

## [0.11.0] - 2026-12-22

### Added

- Session-level tool selection in the right sidebar's **Tool selection** entry.
  It inherits the global surface and overlays enabled, deferred, and disabled
  choices for individual tools in one session, using the same search ranking and
  group metadata as the global page. Choices persist as plugin records in the
  session log, survive resume, follow forks, and are exposed to the page through
  a session projection; per-tool and reset-all controls return tools to the
  global state. Global configuration and other sessions stay unchanged, fixed
  plugin tools and agent-scope tools remain locked, and the page is available in
  both modes.

- The management page's tool switch becomes a three-state control: enabled,
  deferred, and disabled. A disabled name leaves the direct
  surface, the deferred catalog, the capability summary, and its `tool:<name>`
  prompt guidance; search, `status`, direct calls, and `tool_dispatch` no
  longer reach it, and an exact-name search returns no "disabled" hint. The
  page writes `alwaysVisible` and `disabledTools` in one edit through the
  configuration editor. Fixed plugin tools and agent-scope tools stay fixed and
  cannot be disabled.

- The management and session pages group deferred tools by function for DSH's
  own tools and by plugin for tools that plugins inject. The enabled section
  stays separate; the deferred catalog card also contains the disabled section
  as a subsection. The card, its subgroups, and the disabled subsection collapse
  independently, and the card and its subgroups start collapsed.

- The management page gains a tool search field above the state sections. It
  filters and ranks every tool with the same ranking engine as the session
  page (name, description, group aliases, and Chinese terms), locks the
  sections open while a query is active, and restores the previous collapse
  state when the query is cleared. The catalog snapshot now carries the same
  JSON-safe search index the session snapshot ships.

### Changed

- Upgraded the host baseline to DSH `0.3.0-rc.4`. Native-root tool discovery
  and scopes now use `ctx.tools.getAll()` instead of the removed
  `schemas()`/`definitions()`/`executable()` registry APIs; nested dispatch
  follows the `parent.token` and `toolStep` contracts; the PTC SDK renderer loads from
  `@deepseek-ai/dsh-tool-registry-ptc` (TypeScript only); session plugin records
  use `@deepseek-ai/dsh-session-store`; peers and the Node engine requirement
  match the new host.

- Raised the default `capabilitySummaryCharacters` budget from `1500` to
  `4000`, so larger compositions no longer truncate the injected capability
  summary by default. Native-root compositions now pass the PTC runtime's
  `programFormat` when they regenerate a `tools:sdk` section. A PTC root
  registry is detected and left unchanged because DSH `0.3.0-rc.4` exposes no
  public API for its bindings.

- The management and session pages now share a compact visual system: larger
  page titles, right-aligned section and group counts, a three-state distribution
  strip, neutral segmented controls, dot-style source chips, and a session
  summary that stays in place while it is fully inheriting the global
  configuration. The middle state is now named **Deferred** and presented as a
  catalog card with a large count, a category tick ruler, and an accent-tinted
  surface; the overview strip uses the same accent. The deferred catalog starts
  collapsed on both pages and now contains the disabled section as a nested
  subsection; the trailing page tool-count footnote and disabled-row descriptions
  are removed. Save-status text is intentionally omitted so saves no longer shift
  the layout; controls disable while a save is pending, and failures remain
  announced as alerts.

- Search locks the catalog, section, and subgroup toggles open while a query is
  active and restores the previous expansion when it is cleared. The nested
  disabled heading uses a lower heading level, the catalog description is linked
  to its toggle for assistive technology, per-row reset buttons name their tool,
  and the catalog chevron follows the same direction and reduced-motion handling
  as the other disclosure controls.

- The management page is now an esbuild bundle of ES modules under `src/ui/`;
  the shipped `client.js` is minified and smaller. Surface selection and tool
  classification live in `src/shared/`; the host applies both and the page
  renders the resulting group metadata, so the two sides cannot drift when
  updated together. If an older Host snapshot omits the group metadata, the
  page keeps deferred tools in one plugin group instead of hiding them; restart
  the Host to restore normal grouping.

### Fixed

- `tool_dispatch` now records each nested target call with the host's log-only
  `tool/ptc-dispatch-start` and `tool/ptc-dispatch` events, forwards the target
  schema to the inner pipeline, and shapes the settled log copy through
  `tools/ptc-dispatch-log`. Deferred plan previews and cards, `read_image`
  image cards, and other client views that reconstruct nested calls now receive
  the nested target events in addition to the outer `tool_dispatch` call and
  result; the model-visible request and result stay unchanged. Sessions
  recorded before this change lack the nested records.

- Disabled tools now lose their `tool:<name>` prompt guidance in `dynamic`
  mode too; previously that mode had no disabled-name check for guidance.
- A management-page save preserves stored `disabledTools` entries that name
  plugin-fixed or agent-scope tools, so saving from one agent cannot silently
  re-enable that tool for another agent.
- A disabled-only edit reuses the frozen stable-surface candidates instead of
  rescanning live schemas, so a tool registered after the first assembly cannot
  be promoted by disabling an unrelated tool. The capability summary stays
  frozen unless a family appears or disappears.
- `disabledTools` rejects wildcard entries in config resolution and in the
  page save path instead of storing an inert name that matches nothing.
- The three-state management control uses a roving tab stop and
  Arrow/Home/End keys.

- A `tool_search` status listing no longer repeats the tool name for a
  single-tool family whose id is that name (`x_search`, `apply_patch`, and
  similar automatic groups): the family line already names the member, so the
  listing prints it once. The canonical `groups` value is unchanged.

- The built-in function groups recognize the shipped DSH tools that are
  deferred by default (`cua`, `lsp`, the `cordis_*` verbs, and the
  job/terminal/session families), and known plugin families include the
  modsearch tools (`read_page`, `x_search`).

## [0.10.0] - 2026-12-13

### Changed

- The discovery prompt and the `tool_search` description now make a catalog
  check the first action for an unclear or possibly unsupported request: search
  with the request's own nouns before guessing, before claiming the capability
  is missing, and before asking the user to enable a tool. A first query that
  matches nothing is retried once with an English equivalent.

- Refactor: sources are grouped by domain (`config`, `types`, `catalog`,
  `protocol`, `runtime`, `render`, `host`, `eval`) and `index.ts` is only the
  entry point. Behavior, public exports, and the packaged paths are unchanged.
  The root `client.js` is now generated from `src/ui/` fragments by
  `scripts/build-client.mjs`; `pnpm run check` fails when it is stale.

### Fixed

- Search ranking no longer lets function words or partial family labels inflate
  a score: tool queries drop common English function words, a built-in alias
  table maps Chinese phrases and common English paraphrases to the vocabulary
  tool definitions use, and a family label matches on word boundaries including
  its plural forms. Abbreviations such as `US`, `IT`, and `ME` resolve by name,
  while their lowercase pronoun forms match nothing.

- An identifier-shaped query with no catalog name hit returns nothing instead of
  filling `maxResults` from shared tokens.

## [0.9.1] - 2026-12-12

### Changed

- Repeat detection reads the salted definition id from the earlier search's
  presentation metadata instead of an `@name@fingerprint` marker in the
  model-facing text. The rendered result stays clean, and a tool description or
  output cannot fake a repeat.

- The family legend now reads `* = schema in this result; ! = already in
  history; ~ = Skill contract; unmarked = dispatchable, definition not in this
  result — search the exact name`.

- `tool_dispatch` and the discovery prompt name every dispatchable source: an
  exact match, a family member, a Skill binding, or a status listing that grants
  dispatch. The whole-family sentence appears only in `familyDiscovery: family`
  mode.

### Fixed

- A compacted-away or pruned search result no longer keeps its definition
  hidden behind "signature already in history"; nested `run_code` searches never
  count as model-visible.

- The discovery prompt no longer tells the model to refuse names that are not on
  the visible surface, which contradicted its own discovery rule.

- A failed exact-name search reports that the name is not in the catalog instead
  of advising a more specific capability query.

## [0.9.0] - 2026-12-12

### Changed

- **Renamed for the new project:** the npm package is now
  `@mr.robot/dsh-progressive-tools` and its composition entry id is
  `dsh-progressive-tools` (previously `@everclear077/dsh-progressive-tools` and
  `progressive-tools`). Wire protocol strings stay `dsh-progressive-tools/v*`,
  so session replay is unaffected. Remove the old package and rename the
  profile patch row; keeping both installed makes one entry fail on duplicate
  service registration.

- `tool_dispatch` takes the target name in the required top-level `tool` field,
  for example `{"tool": "browser_open", "arguments": {...}}`. `arguments` is
  optional and defaults to an empty object, because each target defines its own
  parameters. A call wrapped as `{"tool": "tool_dispatch", "arguments": {...}}`
  is unwrapped before resolution. The old `name` field is gone: it collided
  with target tools that declare their own `name` parameter.

- `tool_search` renders compact plain text instead of JSON: one signature line
  per match, a flattened description cut at its first sentence (or capped at
  140 characters), a family line, and an in-history marker whose fingerprint
  is salted per agent, so a tool description or output cannot forge another
  definition's marker. A `schema:` line keeps complex parameter trees and
  constrained scalars callable, and `reload: true` forces it. The canonical
  value keeps the v3 JSON envelope; for the README's two-match example the
  940-character canonical value renders as 420 characters of text (-55%).

- The default direct surface is now `read, edit, bash, skill, write,
  web_search, todo_write, ask_user_question` (previously `skill,
  ask_user_question, report, submit_*, structured_output*, read, write, edit,
  glob, grep`). The bundle patch ships the list, so the composed config shows
  it and a profile `cordis.patch.yml` row replaces it wholesale; a test keeps
  the patch list and `DEFAULT_ALWAYS_VISIBLE` in sync.

- Tools registered in the agent's own scope cannot be restricted away, so they
  stay directly callable and out of the deferred catalog on every rebuild.
  Previously such a tool could be visible on the request while `tool_dispatch`
  treated it as deferred, and the management page listed it as disabled.

### Added

- A new SVG identity: two descending layers funnelling into a lens,
  replacing the old bars-and-dot mark. The icon is a transparent 36×36 mark
  under `assets/`, so Plugin Manager draws its own tile behind it.

### Documentation

- Consolidated the documentation set: both READMEs, configuration, architecture,
  testing, migration, and troubleshooting remain. Dated status, roadmap,
  upstream review, release posts, cost reports, and the duplicate workflow and
  documentation-index pages are gone; release notes live in this changelog.

## [0.8.0] - 2026-12-11

### Fixed

- The deferred catalog no longer collapses after a registry change: a rebuild
  now lifts the stable restriction before reading the tool view, so
  `tool_search` keeps finding deferred tools for the rest of the session.
- `tool_dispatch` resolves a deferred tool through the agent's scope chain, so
  tools an agent preset registers in an ancestor scope execute instead of
  failing as "no longer registered".

### Added

- `pnpm run cache-report [session-id]` reads durable session logs and reports
  per-step provider cache hits plus every request-header transition, so a tool
  surface change can be measured against real usage instead of assumed.
- A management page on the plugin's own entry in **Plugins**: every tool of the
  current composition is listed under **enabled** and **not enabled**, and each
  switch saves `alwaysVisible` through the profile's configuration editor, so
  the user layer no longer needs a hand edit. Turning a tool off moves it into
  the on-demand catalog; `tool_search` and `tool_dispatch` still reach it. The
  Host provides `progressiveTools/catalog` for the live inventory, unioned
  across the global registry and every scope in each live agent's chain so
  preset-mounted tools appear, plus `progressiveTools/setVisible`, which saves
  through `ctx.configEditor.edit()` into the profile's own layer. `alwaysVisible`
  is volatile, so a save is committed into the running plugin instead of
  restarting it and the next request reassembles the stable surface. The browser
  half registers into `plugins.bundle.config`.

## [0.7.0] - 2026-09-29

### Changed

- Target host runtime `0.2.0-rc.1`. Core peers match that baseline.
  `0.1.7-rc.2` is no longer accepted. Cordis `~4.0.4` and the validator
  `~3.18.4` are unchanged.
- Recognize host `ToolSchema.deferLoading`. stable-proxy still removes
  deferred catalog tools from the assembled request. A tool already on the
  stable surface keeps the flag. Routes without tool updates materialize
  that flag as an immediate schema, so it is not the discovery mechanism.

## [0.6.0] - 2026-09-25

### Changed

- Target host runtime `0.1.7-rc.2`. Core peers, Cordis `~4.0.4`, and the
  validator `~3.18.4` match that baseline. `0.1.5-rc.1` is no longer accepted.
- Initialize discovery on `agent/created`. Replay reads current tool-result
  messages and still accepts older tool-result content blocks.
- PTC fixtures follow `ctx.ptcRuntime`. Program bindings are unchanged.

## [0.5.1] - 2026-09-25

### Changed

- Publish on npm as `@everclear077/dsh-progressive-tools`. The unscoped name
  `dsh-progressive-tools` is already owned by another account.

## [0.5.0] - 2026-09-25

### Changed

- Default stable search results use `dsh-progressive-tools/v3`: an exact name
  returns only that tool, a family member table is listed once, cumulative
  discovery stays in presentation metadata, and repeated definitions already
  present in derived history return a short notice unless `reload` is set.
- Default `tool_dispatch` returns `dsh-progressive-tools/dispatch-v2`
  (`protocol`, `tool`, `value`). Rendered content is not copied into the
  program value. `legacyResults: true` restores the previous envelopes.
- `estimatedSavedTokens` remains a metadata alias of `omittedDefinitionTokens`.
  It estimates definitions omitted from the top-level tool list. It is not a
  net task saving.
- Deferred `tool:<name>` guidance is removed from the stable prompt and
  attached when that tool's definition is loaded. A frozen capability summary
  lists classes without members or live discovery counts.
- Keep high-frequency filesystem tools (`read`, `write`, `edit`, `glob`,
  `grep`) on the default stable surface so ordinary file work does not pay a
  search-then-dispatch round.
- Lower default `maxResults` from `5` to `2` so each search writes fewer full
  schemas into conversation history.
- Tell the agent not to search merely to prove a named tool is missing: refuse
  invented or uncallable names from the visible surface, and still search
  before declaring a needed capability class unavailable. An unmatched
  identifier query now returns no definitions instead of filling `maxResults`
  with unrelated schemas.

### Added

- `maxResultCharacters`, `repeatDefinitions`, `profile: coding` (optional),
  `resultBudget` (optional, with `tool_result_read`), and `familyDiscovery`.
- `pnpm run baseline` writes a deterministic character report. It does not
  call a model. Paid task comparison is still outstanding.
- `resultBudget` also replaces the model-facing `run_code` text through
  `tools/post-execute`. The program value is unchanged, and a nested dispatch
  is not budgeted a second time.
- `autoloadMaxTools` (default `0`) can place a small deferred catalog on the
  frozen surface. `profile: auto` adds registered terminal tools at the first
  assembly. Neither changes the default surface.
- Search counts document frequency once per query. Exact-name ranking is unchanged.

### Docs

- Record measured token, cache, latency, and task-outcome impact in both
  READMEs, with an architecture overview figure.
- Replace the ASCII `stable-proxy` sketch in both READMEs with a staged
  request-flow diagram (registry, frozen surface, three call paths, dispatch
  pipeline).

## [0.4.0] - 2026-09-13

### Changed

- Target runtime `0.1.5-rc.1` explicitly; older runtimes are no longer supported
  by this checkout. Align the validator with version `3.18.2` and update the lockfile.
- Use `ToolCallId`, session event snapshots, and current PTC dispatch records.
  Recognize historical nested records when the host retains them as ignorable
  events; the plugin does not migrate host session files.
- Update the integration fixture for asynchronous agent creation and session
  projections, and compare the actual leading system message in requests.

### Added

- PTC and both-mode bridge regressions for TypeScript/Python SDK stability,
  direct-call denial, target validation, and discovery restoration after reload.
  These use a binding runtime fixture, not language interpreters.
- Documentation navigation, setup, migration, troubleshooting, verification
  boundaries, coding workflow, release/rollback procedure, and maintenance roadmap.
- Pull request and issue templates with reproducible acceptance evidence.

## [0.3.0] - 2026-08-25

Upgrading changes the stable discovery prompt text, so every deployment pays
one context-cache cold start on the first request after the upgrade; the
prefix is byte-stable again from the second request onward.

### Added

- Family-wide discovery: each stable search match lists every member tool name
  of its family (`groupTools`), and the whole family becomes dispatchable from
  that one search, so a plugin's tool surface is no longer truncated to the
  top-ranked slice.
- Stable-proxy `status` action lists every deferred family with member tool
  names, giving the model a catalog-browsing fallback when a search query has
  no lexical overlap.
- `statusGrantsDiscovery` option (default `false`): when enabled, one `status`
  listing makes every cataloged name dispatchable. The default keeps dispatch
  behind a seen schema and the rejection message points to the deterministic
  exact-name recovery search.
- Generic verb prefixes (`get`, `list`, `create`, ...) never merge into
  automatic families, so unrelated plugins sharing a prefix stay separate.
- The built-in image-generation family covers generation task helpers such as
  `get_image_generation_task` and `cancel_image_generation_task`.
- CJK character-bigram tokenization so queries without space-delimited words
  match deferred definitions and family metadata without configured aliases.
- `tool_dispatch` delegates its parallel-scheduling classification to the
  target tool, so concurrency-safe deferred tools keep overlapping execution.
- Documentation: an ecosystem onboarding checklist (`alwaysVisible` for
  high-frequency tools, `skillBindings` for Skill-shipping packages, explicit
  `groups` for unconventional names).

### Changed

- Search results now record per-call discovery increments in the rendered
  text, plus a cumulative `discoveredCount`; the cumulative name list moved to
  presentation metadata, so conversation growth stays bounded and resume
  restores full state from the latest surviving entry.
- The stable discovery prompt clarifies that names mentioned elsewhere in the
  prompt still require discovery, and points to `status` for catalog browsing.
- `max_results` values outside the configured range are clamped instead of
  rejected, matching upstream tool-search semantics.

### Fixed

- The routing guard prepares per-agent state on demand, closing a
  direct-call window before the first assembly or session-start event.
- Discovered-tool state survives registry refreshes such as provider
  reconnects; dispatch validates catalog membership at call time.
- Dispatch failures preserve the real tool's structured error code instead of
  collapsing it into an unstructured message.

## [0.2.0] - 2026-08-25

### Added

- Cache-stable `stable-proxy` mode as the new default.
- Fixed first-request surface with `tool_search`, `tool_dispatch`, and
  configurable common direct tools.
- Exact definition search with BM25-style lexical ranking over nested schema
  text and multilingual family aliases.
- Nested real-tool dispatch through the complete DSH execution pipeline.
- Monotonic routing guard for direct-call and Code Mode bypass prevention.
- Stable Code Mode SDK projection and conservative tool-guidance deferral.
- Real AgentLoop request regression test for first-request and prefix stability.

### Fixed

- First request no longer sends the full tool catalog before progressive state
  takes effect.
- Dynamic-mode search and Skill activation now affect the immediately following
  request instead of lagging one request boundary.
- Request lifecycle documentation now matches the official assembly order.

### Changed

- Search returns exact tool definitions in stable mode instead of activating a
  whole family.
- Agent-scoped tools can be deferred in stable mode.
- `dynamic` is now an explicit compatibility mode.

## [0.1.0] - 2026-08-25

### Added

- Per-agent progressive tool discovery through the official scoped restriction
  API.
- Configurable family rules, multilingual aliases, and automatic fallback
  grouping.
- Token-budget, LRU, family-cap, and turn-TTL retention controls.
- Optional skill-to-family activation bindings.
- Dynamic registry refresh and reversible lifecycle cleanup.
- Resume restoration for top-level and nested discovery calls.
- Bundle manifest, GitHub source-install build path, documentation, tests, and
  continuous integration.

[Unreleased]: https://github.com/eliotOrderson/dsh-progressive-tools/compare/v0.13.2...HEAD
[0.13.2]: https://github.com/eliotOrderson/dsh-progressive-tools/releases/tag/v0.13.2
[0.13.1]: https://github.com/eliotOrderson/dsh-progressive-tools/releases/tag/v0.13.1
[0.9.0]: https://github.com/eliotOrderson/dsh-progressive-tools/releases/tag/v0.9.0
[0.8.0]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/everclear077/dsh-progressive-tools/compare/f2bd297...v0.4.0
[0.3.0]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.2.0...f2bd297
[0.2.0]: https://github.com/everclear077/dsh-progressive-tools/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/everclear077/dsh-progressive-tools/releases/tag/v0.1.0
