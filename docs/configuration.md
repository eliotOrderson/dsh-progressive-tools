# Configuration reference

Configuration is validated when the plugin loads. Invalid modes, names,
limits, duplicate family IDs, empty patterns, and bindings to unknown families
fail loudly.

## Layer order

The package ships its defaults in [`cordis.patch.yml`](../cordis.patch.yml).
DSH composes bundle layers first, then the profile's `cordis.patch.yml`, then
`$DSH_HOME/cordis.patch.yml`, then `--patch` overlays. Later layers win; the
config editor refuses to save when a home patch or overlay overrides a profile
row. A row for `dsh-progressive-tools` replaces the earlier row's whole `config`
object, so no package default can override a user setting. The plugin page
updates `alwaysVisible` and `disabledTools` inside the profile row and keeps
that row's other keys. A hand-written profile row that sets only those fields
drops other bundle-configured fields; schema defaults then fill them.
Per-session choices are not a configuration layer; they live in the session log.

## Options

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `mode` | (`stable-proxy` \| `native-call`)[] | `[stable-proxy, native-call]` | Enabled mode set. The default enables both modes at once, reproducing the previous hybrid behavior. `[stable-proxy]` is the dispatcher-only fallback; `[native-call]` enables direct calls. |
| `autoPatchHost` | boolean | `true` | When `native-call` needs `ToolsService.setInjected` and the running host lacks it, apply the bundled host patch to the running profile's DSH installation and require a restart. Set false to keep the host files untouched and apply the patch manually with `pnpm run patch:host`. |
| `toolName` | string | `tool_search` | Discovery tool name. |
| `dispatchToolName` | string | `tool_dispatch` | Dispatcher name. Registered in every mode set; must differ from `toolName`. |
| `alwaysVisible` | string[] | bundle-patch list below | Exact names or `*` patterns kept on the fixed direct surface. |
| `disabledTools` | string[] | `[]` | Exact names removed from the direct surface, the deferred catalog, and that tool's prompt guidance. Fixed and agent-scope names are ignored. |
| `groups` | group[] | built-in rules | Ordered search and Skill-binding families; first match wins. |
| `skillBindings` | binding[] | `[]` | Successful Skill calls that discover named families. |
| `maxResults` | integer | `2` | Maximum exact definitions returned by search. |
| `requireDiscovery` | boolean | `true` | Require a search hit, family-wide discovery, or Skill binding before `tool_dispatch`. Direct calls still need a loaded schema or a Skill-binding grant. |
| `deferToolGuidance` | boolean | `true` | Remove exact hidden `tool:<name>` prompt sections; reattach them when that definition loads. |
| `charactersPerToken` | integer | `4` | Characters represented by one estimate token. |
| `legacyResults` | boolean | `false` | `stable-proxy` only: restore the v2 search value and the v1 dispatch envelope that repeats `content`. Output only: the dispatch input is always `{tool, arguments}`. |
| `maxResultCharacters` | integer | `12000` | Search budget measured on the serialized `{match, family}` value. Schemas are not truncated; one oversized definition is still returned. |
| `profile` | `default` \| `coding` \| `auto` | `default` | `coding` adds terminal-tool patterns; `auto` only when a matching tool exists at the first assembly. An explicit `alwaysVisible` list that differs from the default wins. |
| `repeatDefinitions` | `compact` \| `full` | `compact` | Return a short notice when the same definition is still in history. The recorded definition id is salted per agent, so a plugin reload returns full definitions once. `tool_schema: true` forces the full definition; a compacted, pruned, or nested result re-sends it. |
| `capabilitySummaryCharacters` | integer | `4000` | Budget for the frozen capability summary when only `stable-proxy` is enabled and the deferred name list when `native-call` is enabled. The `stable-proxy` summary lists classes with their member tool names; when over budget it falls back to whole class ids, then drops whole class lines with a count, never splitting a name. The `native-call` list keeps complete names and reports how many were omitted when shortened. |
| `resultBudget` | boolean | `false` | Budget large model-visible `run_code` results, budget `tool_dispatch` text, and register `tool_result_read`. Program values are not truncated. |
| `resultBudgetCharacters` | integer | `8000` | Direct-dispatch model-text budget used when `resultBudget` is on. |
| `familyDiscovery` | `family` \| `matched` | `family` | `matched` discovers only tools whose schema was returned. |
| `autoloadMaxTools` | integer | `0` | When positive, a deferred catalog of this size or smaller is placed on the frozen surface at first assembly. Later registrations do not expand it. |

## Direct surface

The bundle patch ships these patterns:

```yaml
alwaysVisible:
  - read
  - edit
  - bash
  - skill
  - write
  - web_search
  - todo_write
  - ask_user_question
```

`tool_search` and `tool_dispatch` are added automatically.
A matching tool must exist in the registered composition when the first assembly
freezes the session surface. An exact entry offered by an inherited inclusion
but still gated per Agent is allowed in advance and appears once the provider
makes it ready. Deferred tools follow the Agent's live visibility too: the
catalog is rebuilt when the Agent-visible set changes, even if the host emits no
`tools/change`, so a tool hidden by provider readiness stops being searchable
and returns when it is available again. That membership change can alter the
deferred name list in the system prompt once. Tools registered later enter the
deferred catalog even when their names match an `alwaysVisible` wildcard, so the
active session prefix stays stable; a new session sees the new composition.
Keep the list small:
every entry costs input tokens on every request. Add a tool only when its schema
is cheap relative to a search round.

## Wildcards

`alwaysVisible`, `groups[].include`, and `groups[].exclude` use anchored `*`
wildcards over complete tool names. Every other character is literal; matching
is case-insensitive.

```yaml
alwaysVisible:
  - approval_*
  - submit_*
```

## Family rules

```yaml
groups:
  - id: browser
    description: Browser navigation and page interaction
    aliases: [browser, web page, 浏览器]
    include: [browser_*]
    exclude: [browser_experimental_*]
```

Rules are evaluated in order and a tool belongs to at most one configured
family. Unmatched tools group by the first underscore-delimited prefix when at
least two share it; generic verb prefixes (`get`, `set`, `list`, `create`,
`delete`, `update`, `add`, `remove`, `cancel`, `run`, `start`, `stop`, `send`,
`read`, `write`, `new`, `check`) never merge. Family metadata improves
exact-tool search and one search discovers the whole family, so a wrong rule
unlocks unrelated names. Keep custom rules precise.

Built-in rules cover browser, vision, image generation, filesystem, terminal,
web, database, remote operations, memory, workbench, teams, subagents,
workflows, and generated interfaces. Write explicit rules for third-party
packages whose names do not follow these prefixes.

## Skill bindings

Bindings inspect the `name` or `skill` argument of a successful tool named
`skill`:

```yaml
skillBindings:
  - skill: browser-automation
    groups: [browser]
  - skill: database-operations
    groups: [database]
```

Bound tools become direct-callable when `native-call` is enabled and are
dispatchable in every mode; the Skill instructions should describe the tools and their arguments,
otherwise call `tool_search` to load the exact definitions.

## Discovery gate

When `native-call` is enabled, a tool can be called directly only after a successful search
loaded its definition or a Skill binding granted it. In every mode,
`requireDiscovery: true` makes `tool_dispatch` accept names matched by a search,
listed as a family sibling, or introduced by a Skill binding. This catches
guessed or stale names before execution.

The rejection message points to the deterministic recovery — search the exact
name once and dispatch. Direct calls still need a loaded schema or a
Skill-binding grant.
`requireDiscovery: false` is for deployments where another trusted catalog
supplies exact names and schemas; it makes dispatch accept catalog names
without a discovery grant, while direct calls to deferred names remain denied
unless already loaded.

## Direct calls

Direct calls are enabled by default because the default mode set is
`[stable-proxy, native-call]`. The combined modes behave as the previous hybrid:
the model can call a search-loaded tool directly on the next step or dispatch it
with `tool_dispatch`. The discovery prompt offers both routes, and the system
prompt lists deferred tool names without loading their schemas. Set
`mode: [stable-proxy]` for the dispatcher-only fallback, which keeps the
capability summary because it has no direct-call route.
The top-level tool declarations stay unchanged; discovered definitions and
parameter descriptions are present only in the append-only search result.
`tool_search` accepts full matches (including repeats) as direct-callable;
family siblings marked `name-only` still need an exact-name search before a
direct call, but are dispatchable once discovered. Skill-bound tools are
direct-callable through their Skill contract. Disabled tools remain rejected.

This mechanism is a possession-style execution admission, not DSH's native
tool-addition protocol. The [README comparison](../README.md#direct-calls)
distinguishes the two. The plugin has no native tool-addition mode.

Direct calls require the current `ToolsService.setInjected` admission contract. If the
running host lacks it and `autoPatchHost` is true (the default), the plugin
applies the bundled host patch at load to the running profile's DSH
`installAnchor` and requires a DSH restart; no `DSH_ROOT` or shared
`profiles/node_modules` layer is required. With
`autoPatchHost: false`, the plugin refuses a mode set that includes `native-call`
on an unpatched host. A mode set that includes `native-call` is incompatible
with `legacyResults: true`; use `mode: [stable-proxy]` for the legacy output
envelopes. Same-step discovery and a direct call are not
supported because the host captures the step's tool declarations before the
search result exists. PTC root registries are not supported. See
[direct calls](./architecture.md#direct-calls) for the host contract.

The helper remains available for custom installations and for
`autoPatchHost: false`. Apply it from this checkout with `pnpm run patch:host`.
It is pure Node; it finds the installed host through `--root`, `DSH_ROOT`,
`DSH_INSTALL_DIR`, module resolution of `@deepseek-ai/dsh`, then the legacy
`$DSH_HOME` (default `~/.dsh`) shared layer, and needs no external `patch`
command. Pass `-- --dry-run` to check without writing, or `-- --root <path>` to
name the DSH package for a custom installation. It validates the exact
DSH/dsh-tools version pair; the current patch target table covers `0.3.0-rc.4`
and `0.3.0-rc.5`. It backs up the patched files, applies the patch, and verifies
it before reporting success. It replaces files atomically and refuses targets
that are symbolic links or resolve outside the package.

Both patch paths keep the original files in a hidden
`.stable-direct-backup-*` directory inside the patched package. The helper
prints that path; the automatic path reports it in the restart error. Copy the
original files back and restart DSH to roll back the host patch.

A host carrying the v1 or marker-2 stable-direct patch is migrated
automatically. Both paths reverse the bundled legacy patch, verify that the
current patch applies to the recovered originals, back up those originals, and
write the current contract. Restart DSH after migration. A host that matches no
bundled legacy patch still requires the manual restore above.

## Guidance deferral

`deferToolGuidance: true` removes only sections whose names map exactly to a
deferred tool:

```text
tool:<deferred-name>
tool:<deferred-name>:<suffix>
```

It does not guess package ownership or delete general sections. A package that
registers one shared family section should move large operational instructions
into a Skill or keep the section always visible.

## Onboarding an existing plugin ecosystem

1. Add high-frequency small tools to `alwaysVisible`. Anything the model calls
   nearly every turn should not pay a search-then-dispatch round.
2. Bind plugin-shipped Skills with `skillBindings`, so loading a Skill makes its
   tools dispatchable in the same turn.
3. Write explicit `groups` rules with multilingual aliases for packages whose
   names do not follow common prefixes. Review proposed rules before applying
   them: over-broad rules unlock unrelated names.

## Token estimates

```text
ceil(JSON.stringify(schema).length / charactersPerToken)
```

This is deterministic diagnostic data, not provider billing. For the frozen
surface, `estimatedSavedTokens` is the deferred catalog estimate, mirrored as
`omittedDefinitionTokens`; it is not a net task saving. The baseline helper is a
character measurement, not a paid run.

## Tool states and plugin page

The management page lists the composition's tools in **enabled** (directly on
the surface), **deferred**, and **disabled** states. Each row is a three-state
control. Deferred tools are grouped by function for DSH's own tools and by
plugin for tools that plugins inject. The deferred catalog card contains the
deferred groups and the disabled subsection; the card, its subgroups, and the
disabled subsection collapse independently, and the card and its subgroups start
collapsed. The list unions the global registry with every scope in each live
agent's chain. Above the sections, a compact distribution strip summarizes the
enabled, deferred, and disabled counts.

A search field above the strip filters and ranks every tool with the same
engine the session page uses; while a query is active the sections lock open,
and clearing the query restores the previous collapse state.

Tools registered in an agent's own scope cannot be restricted away, so the page
marks them **agent scope** and locks their control: the host cannot keep their
schema out of the request. `tool_search` and `tool_dispatch` are
**plugin-fixed** in every mode; `tool_result_read` (when `resultBudget`
registers it) is **plugin-fixed** as well. Neither fixed kind nor an agent-scope
row can be disabled. All other rows can move between the three states, except
that a positive `autoloadMaxTools` locks the controls; the disabled list still
wins while it is on.

A state change writes both lists. A wildcard survives a save only when every
tool it currently covers stays enabled, otherwise its remaining matches become
exact names; a disabled name is never covered. `alwaysVisible` and
`disabledTools` are volatile, so the running plugin adopts the lists without a
restart and the next request assembles with the new surface; that one-time
change invalidates the provider prefix cache. A page save preserves stored
entries naming ignored tools, so saving from one agent cannot re-enable a tool
for another. A disabled-only save also reuses the frozen surface, so a tool
registered after the first assembly stays in the catalog.

`disabledTools` is an exact-name list. It removes a name from the direct
surface, the deferred catalog, the capability summary, and that tool's
`tool:<name>` prompt guidance, so a search, a direct call, and `tool_dispatch`
all fail to reach it. It overrides `alwaysVisible`. The list
does not unregister the tool, erase history, or act as an authorization
boundary; see [requirements](./requirements.md#non-goals).

## Per-session tool choices

The right sidebar's **Tool selection** page does not write global
configuration. It stores exact-name choices in the session log and applies them
after the global surface is computed, including after `alwaysVisible`,
`disabledTools`, `mode`, `profile`, `autoloadMaxTools`, and fixed-tool rules.
Each choice is **enabled** (direct), **deferred**, or **disabled**; the same
surface-selection rules, search ranking, grouping, and disabled-name
reachability apply inside that session. A session may defer a tool that global
autoload promoted, or enable a globally disabled or deferred tool. Global fields
and surfaces for other sessions are unchanged. The deferred catalog card, its
nested disabled subsection, subgroup collapsing, and search behave as on the
global page; a search query opens the catalog and its subgroups while it is
present, locks the catalog, section, and subgroup toggles, and restores the
previous expansion when it is cleared. The session summary line stays visible
when no overrides exist; the distribution strip follows the filtered view.

Fixed plugin tools and tools registered in an agent's own scope remain locked.
The session page offers no state for them, and a stored malformed or stale
choice for such a name is ignored by the runtime. Forks copy the choice records
present at the fork point. **Use global** removes one tool's choice; **Reset all
to global** removes every choice, leaving unoverridden tools on the current
global configuration. Removing the plugin leaves the plugin-owned records inert
and the session follows global configuration again.

Each page write appends a complete canonical choice list as a plugin record, and
the last valid record wins, so an interrupted or older record cannot resurrect a
stale combination. A choice takes effect the next time that session prepares its
tool surface. It may change that session's provider prefix once, without
changing another session. The page is available in every mode.

Like the global disabled list, this is model reachability rather than an
authorization boundary. A schema or search result already in the conversation's
history cannot be erased, and programmatic callers outside the plugin's routing
keep their own access.
