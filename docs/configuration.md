# Configuration reference

Configuration is validated when the plugin loads. Invalid modes, names,
limits, duplicate family IDs, empty patterns, and bindings to unknown families
fail loudly. Dynamic-only fields are validated in stable mode too, so switching
modes cannot reveal a latent bad configuration later.

## Layer order

The package ships its defaults in [`cordis.patch.yml`](../cordis.patch.yml).
DSH composes bundle layers first, then the profile's `cordis.patch.yml`, then
`$DSH_HOME/cordis.patch.yml`, then `--patch` overlays. Later layers win, and a
home patch or overlay can therefore override a profile row; the config editor
refuses to save when that happens. A row for `dsh-progressive-tools` replaces the
earlier row's whole `config` object, so no package default can override a user
setting. The plugin page updates `alwaysVisible` and `disabledTools` inside
the profile row and keeps that row's other keys. Wildcard note: a hand-written
profile row that sets only those fields drops other bundle-configured fields;
the schema default then fills them. Per-session tool choices are not a
configuration layer; they are stored in the session log and overlay only the
individual tool states described under [Per-session tool choices](#per-session-tool-choices).

## Runtime compatibility

Version `0.10.0` targets runtime `0.2.2-rc.5` and pins its core peers to that
tested version. Later prereleases are not covered without a new compatibility
run. Host `deferLoading` is preserved on tools that stay on the stable surface;
deferred catalog tools are omitted from the assembled request because
`tools.restrict()` narrows the agent-scoped view. Native and PTC transports are
separate executor packages the host mounts; the plugin's own `mode` still
selects `stable-proxy` or `dynamic`. Stable `tool_dispatch` calls append the
host's log-only `tool/ptc-dispatch-start` and `tool/ptc-dispatch` records for
the target call; these records never enter the model request. The host owns
session format migration.

## Options

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `mode` | `stable-proxy` \| `dynamic` | `stable-proxy` | Cache-stable dispatch or changing native family activation. |
| `toolName` | string | `tool_search` | Discovery tool name. |
| `dispatchToolName` | string | `tool_dispatch` | Stable dispatcher name. Must differ from `toolName`. |
| `alwaysVisible` | string[] | bundle-patch list below | Exact names or `*` patterns kept on the fixed direct surface. |
| `disabledTools` | string[] | `[]` | Exact names removed from the direct surface, the deferred catalog, and that tool's prompt guidance. Fixed and agent-scope names are ignored. |
| `groups` | group[] | built-in rules | Ordered search and dynamic activation families; first match wins. |
| `skillBindings` | binding[] | `[]` | Successful Skill calls that discover or activate named families. |
| `maxResults` | integer | `2` | Maximum exact definitions returned by stable search, or group matches in dynamic mode. Caller `max_results` outside `1..maxResults` is clamped, not rejected. |
| `requireDiscovery` | boolean | `true` | Require a search hit, family-wide discovery, or Skill binding before stable dispatch. |
| `statusGrantsDiscovery` | boolean | `false` | Let one `status` listing make every cataloged name dispatchable. |
| `deferToolGuidance` | boolean | `true` | Remove exact hidden `tool:<name>` prompt sections; reattach them when that definition loads. |
| `activationGroupLimit` | integer | `1` | Dynamic mode: highest-ranked families activated by one search. |
| `maxActiveGroups` | integer | `3` | Dynamic mode: maximum retained active families. |
| `maxActiveToolTokens` | integer | `6000` | Dynamic mode: approximate active-schema budget. |
| `retentionTurns` | integer | `6` | Dynamic mode: inactive turns before expiry; `0` disables expiry. |
| `charactersPerToken` | integer | `4` | Characters represented by one estimate token. |
| `legacyResults` | boolean | `false` | Restore the v2 search value and the v1 dispatch envelope that repeats `content`. Output only: the dispatch input is always `{tool, arguments}`. |
| `maxResultCharacters` | integer | `12000` | Search budget measured on the serialized `{match, family}` value. Schemas are not truncated; one oversized definition is still returned. |
| `profile` | `default` \| `coding` \| `auto` | `default` | `coding` adds terminal-tool patterns; `auto` only when a matching tool exists at the first assembly. An explicit `alwaysVisible` list that differs from the default wins. |
| `repeatDefinitions` | `compact` \| `full` | `compact` | Return a short notice when the same definition is still in history. The recorded definition id is salted per agent, so a plugin reload returns full definitions once. `reload: true` forces the schema; a compacted, pruned, or nested result re-sends it. |
| `capabilitySummaryCharacters` | integer | `1500` | Budget for the frozen capability summary. It lists classes, not members. |
| `resultBudget` | boolean | `false` | `stable-proxy` only: budget model-visible direct `tool_dispatch` text, shorten `run_code` model text, and register `tool_result_read`. Program values are not truncated. |
| `resultBudgetCharacters` | integer | `8000` | Direct-dispatch model-text budget used when `resultBudget` is on. |
| `familyDiscovery` | `family` \| `matched` | `family` | `matched` discovers only tools whose schema was returned. |
| `autoloadMaxTools` | integer | `0` | When positive, a deferred catalog of this size or smaller is placed on the frozen surface at first assembly. Later registrations do not expand it. |

## Stable direct tools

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

`tool_search` and `tool_dispatch` are added automatically. A matching tool must
exist when the first assembly freezes the session surface. Tools registered
later enter the deferred catalog even when their names match an `alwaysVisible`
wildcard, so the active session prefix stays stable; a new session sees the new
composition. Keep the list small: every entry costs input tokens on every
request. Filesystem names are included because ordinary work calls them every
turn; add another tool only when its schema is similarly cheap relative to a
search-then-dispatch round.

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
`read`, `write`, `new`, `check`) never merge. In stable mode family metadata
improves exact-tool search and one search discovers the whole family; a wrong
rule therefore unlocks unrelated names. In dynamic mode the highest-ranked
whole family becomes natively visible. Keep custom rules precise.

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

Stable mode marks bound tools as dispatchable; the Skill instructions should
describe the tools and their arguments, otherwise call `tool_search` to load
the exact definitions. Dynamic mode activates the bound native families under
its normal cap, budget, and LRU rules.

## Discovery gate

With `requireDiscovery: true`, `tool_dispatch` accepts names matched by a
successful search, listed as a family sibling, or introduced by a Skill
binding. This catches guessed or stale names before nested execution.

A `status` listing is browse-only by default: it shows every family and member
name but does not unlock dispatch. A family whose id is its only member's name
appears once. The rejection message points to the
deterministic recovery — search the exact name once and dispatch. Set
`statusGrantsDiscovery: true` to let one status call unlock the whole catalog;
that trades away the seen-schema guarantee, so reserve it for deployments with
approval layers or read-only tool surfaces. `requireDiscovery: false` is for
deployments where another trusted catalog supplies exact names and schemas;
direct calls to deferred names remain denied and must still go through
`tool_dispatch`.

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
   names do not follow common prefixes. An agent that can enumerate the whole
   composition is a good author for these rules; review the proposal before
   applying it, because rules are static and over-broad rules unlock strangers.

## Token estimates

```text
ceil(JSON.stringify(schema).length / charactersPerToken)
```

This is deterministic diagnostic data, not provider billing. In stable mode
`estimatedSavedTokens` is the deferred catalog estimate, mirrored as
`omittedDefinitionTokens`; it is not a net task saving. The baseline helper is a
character measurement, not a paid run.

## Manage tools from the plugin page

The page lists the composition's tools in **enabled** (directly on the
surface), **deferred**, and **disabled**. Each row is a three-state
control. Deferred tools are grouped by function for DSH's own tools and by
plugin for tools that plugins inject. The enabled section stays separate; the
deferred catalog card contains the deferred groups and the disabled subsection.
The card, its subgroups, and the disabled subsection collapse independently, and
the card and its subgroups start collapsed. The list unions the global registry
with every scope in each live agent's chain. A category tick ruler inside the
card tracks the deferred groups; above the sections, a compact distribution
strip summarizes the enabled, deferred, and disabled counts. Section and group
counts sit at the right edge of the same rail.

Tools registered in an agent's own scope cannot be restricted away, so the page
marks them **agent scope** and locks their control: the host cannot keep their
schema out of the request. `tool_search` is **plugin-fixed** in both modes;
`tool_dispatch` and `tool_result_read` (when `resultBudget` registers it) are
**plugin-fixed** in `stable-proxy` mode. Neither fixed kind nor an agent-scope
row can be disabled. All other rows can move between the three states, except
that a positive `autoloadMaxTools` locks the controls as described below.

A state change writes both lists. A wildcard survives a save only when every
tool it currently covers stays enabled, otherwise its remaining matches become
exact names; a disabled name is never covered. `alwaysVisible` and
`disabledTools` are volatile, so the running plugin adopts the lists without a
restart and the next request assembles with the new surface; that one-time
change invalidates the provider prefix cache, exactly like a hand edit.

## Per-session tool choices

The right sidebar's **Tool selection** page does not write this configuration.
It stores exact-name choices in the session log and applies them after the
global surface is computed, including after `alwaysVisible`, `disabledTools`,
`mode`, `profile`, `autoloadMaxTools`, and fixed-tool rules. Each choice is
**enabled** (direct), **deferred**, or **disabled**; the same
surface-selection rules, search ranking, grouping, and disabled-name reachability
apply inside that session. A session may defer a tool that global autoload
promoted, or enable a globally disabled or deferred tool. Global fields and
surfaces for other sessions are unchanged. The deferred catalog card, its
nested disabled subsection, subgroup collapsing, and search behave as on the
global page; a search query opens the catalog and its subgroups while it is
present, locks the catalog, section, and subgroup toggles, and restores the
previous expansion when it is cleared. The session summary line stays visible
when no overrides exist and shows the inherited state; the distribution strip
follows the filtered view like the section counts.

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
changing another session. The page is available in both modes.

Like the global disabled list, this is model reachability rather than an
authorization boundary. A schema or search result already in the conversation's
history cannot be erased, and programmatic callers outside the plugin's routing
keep their own access.

## Disabled tools

`disabledTools` is an exact-name list. It removes a name from the direct
surface, the deferred catalog, the capability summary, and that tool's
`tool:<name>` prompt guidance, so a search, a `status` listing, a direct call,
and `tool_dispatch` all fail to reach it. It overrides `alwaysVisible`: a name
listed in both is disabled, and the page removes the exact name from
`alwaysVisible` when saving.

The list does not unregister the tool. It is a model-reachability setting, not
an authorization boundary: programmatic callers outside this plugin's routing
keep their own access. Fixed plugin tools (the discovery tool in both modes;
dispatch and the result reader in `stable-proxy` mode) and tools registered in
an agent's own scope are ignored because neither can be fully hidden; the page
labels those rows instead of offering the state. Wildcards are rejected; the
list accepts exact tool names only. A page save preserves stored entries that
name ignored tools, so a save from one agent cannot re-enable a tool for
another agent. When `autoloadMaxTools` is positive, the
page locks the controls because autoload supplies the remaining tools; turn it
off to change a state. Disabled entries still win while it is on.

If the same tool was already visible or discoverable earlier in a live session,
its schema or search result may remain in conversation history. Disabling stops
new exposure and rejects calls, but it cannot erase history; a new session sees
nothing. The list is stored in the profile row with the rest of the plugin
config.

## Full stable example

```yaml
- id: dsh-progressive-tools
  config:
    mode: stable-proxy
    maxResults: 2
    requireDiscovery: true
    statusGrantsDiscovery: false
    deferToolGuidance: true
    alwaysVisible: [read, edit, bash, skill, write, web_search, todo_write, ask_user_question]
    disabledTools: []
    groups:
      - id: browser
        description: Browser navigation and page interaction
        aliases: [browser, web page, 浏览器]
        include: [browser_*]
      - id: database
        description: Database inspection and queries
        aliases: [database, sql, 数据库]
        include: [db_*, sql_*]
    skillBindings:
      - skill: browser-automation
        groups: [browser]
```

## Dynamic mode

`mode: dynamic` retains the v0.1 behavior: a search activates whole native
families, and activation, eviction, or expiry changes the request tool set.
Prefer stable mode when context-cache reuse matters. When activation exceeds
`maxActiveGroups` or `maxActiveToolTokens`, the least recently used unprotected
family is removed first; the current search's families are protected, and a
requested family that alone exceeds the budget stays active and reports the
over-budget estimate.
