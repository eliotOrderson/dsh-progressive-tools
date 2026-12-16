<div align="center">
  <img src="./assets/icon.svg" width="80" height="80" alt="DSH Progressive Tools icon">
  <h1>DSH Progressive Tools</h1>
  <p><strong>Keep the request prefix small and byte-stable. Discover every other tool on demand.</strong></p>
  <p>
    <a href="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml"><img src="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./package.json"><img src="https://img.shields.io/github/package-json/v/eliotOrderson/dsh-progressive-tools" alt="version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="license"></a>
    <img src="https://img.shields.io/badge/host-0.2.2--rc.5-blue.svg" alt="host 0.2.2-rc.5">
    <img src="https://img.shields.io/badge/node-%5E22.19.0%20%7C%7C%20%3E%3D24.0.0-brightgreen.svg" alt="Node 22.19 or 24">
  </p>
  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="./docs/configuration.md">Configuration</a> ·
    <a href="./docs/architecture.md">Architecture</a> ·
    <a href="./docs/migration.md">Upgrade</a> ·
    <a href="./docs/troubleshooting.md">Troubleshooting</a> ·
    <a href="./README.zh-CN.md">中文</a>
  </p>
</div>

DeepSeek Harness sends every registered tool definition on every request, and
changing that list later invalidates the provider prefix cache. This plugin
boots the same composition with a small fixed surface: `tool_search`,
`tool_dispatch`, and a few always-visible tools go on the wire, while the
complete catalog stays in process memory and every discovered call runs through
the ordinary Harness pipeline.

**For profiles that register dozens of tools.** In this repository's 100-turn
benchmark, 71 registered tools became 9 definitions on the wire, with the prefix
unchanged across discovery. That run used the then-default nine-definition
surface; the current bundle default is the list under Configure.

<p align="center">
  <img src="docs/assets/tool-page.png" alt="The plugin's own page in Plugins: the composition's tools and their states" width="880">
</p>

*The plugin page follows the app's own language and theme; this capture uses the Chinese UI.*

## Quick start

**From a GitHub release (recommended).** Every release attaches a prebuilt
tarball; it ships `lib/`, so there is no build step and no pnpm build approval:

```sh
dsh plugin --profile web add \
  https://github.com/eliotOrderson/dsh-progressive-tools/releases/latest/download/dsh-progressive-tools.tgz
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

To pin a version, use that release's asset instead, for example
`https://github.com/eliotOrderson/dsh-progressive-tools/releases/download/v0.10.0/mr.robot-dsh-progressive-tools-0.10.0.tgz`.

**From a source checkout (development).**

```sh
pnpm install && pnpm run build
dsh plugin --profile web add link:$PWD
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

`@mr.robot/dsh-progressive-tools` is not on npm yet. The old
`@everclear077/dsh-progressive-tools` package ends at `0.6.0`, which targets
host `0.1.7-rc.2`; once this package is published, the same command takes
`npm:@mr.robot/dsh-progressive-tools@<version>`.

Then open **Plugins** and the plugin's own entry to set each tool's state.
The composed layer must contain one `dsh-progressive-tools` row; the dump
command above confirms it. Requirements: Node.js `^22.19.0` or `>=24.0.0`, and
host `0.2.2-rc.5` with its exact core peer versions. The unscoped npm name
`dsh-progressive-tools` belongs to another account; this package is scoped as
`@mr.robot/dsh-progressive-tools`.

## Why

Every visible tool definition consumes input tokens on every request, and
changing that list later reduces context-cache reuse. Progressive disclosure
needs both properties at once: a small first request and a byte-stable tool and
system prefix on later requests. `stable-proxy`, the default mode, provides
that contract:

<p align="center">
  <img src="docs/assets/stable-proxy-flow.svg" alt="stable-proxy flow: complete registry in process memory splits into a deferred catalog and a frozen request surface; three call paths then either skip to the ordinary pipeline, search then dispatch, or stop at the monotonic guard" width="920">
</p>

Search changes conversation history, not the top-level tool list. Approval,
guards, argument validation, timeout wrappers, result policy, deferred context,
and cancellation still run for the selected real tool. The default surface
keeps the tools ordinary work calls constantly — `read`, `write`, `edit`,
`bash`, `web_search`, `todo_write`, `skill`, and `ask_user_question` — because a
search-then-dispatch round for them costs more than their schemas.

## Use

The direct surface contains `tool_search`, `tool_dispatch`, the
`alwaysVisible` tools that exist in the composition, and the host's Code Mode
transport when the active tool mode needs it. Everything else is deferred.
Discovery takes a task-oriented query:

```json
{ "query": "browser navigation", "max_results": 2 }
```

The model gets compact plain text, one signature per match plus one family
line:

```text
wait_agent(timeout_ms?: integer) — Wait for input at your next step, including agent messages. Pending input is delivered later.
send_message(agent: string, message: string) — Send a message to an agent. Returns delivery confirmation.

family agent-teams: team_task_create, wait_agent*, send_message*
(* = schema in this result; ! = already in history; ~ = Skill contract; unmarked = dispatchable, definition not in this result — search the exact name)
```

`?` marks an optional parameter and enums render as `"a" | "b"`. A definition
already shown earlier in the session returns as a signature only. When a
signature would hide nested structure or a constrained scalar, the canonical
schema follows on a `schema:` line; `reload: true` forces it for every match.
The canonical result value stays JSON for programs and resume.

Dispatch takes the exact name in `tool` and the target's own parameters in
`arguments`; omit `arguments` when the target has none:

```json
{ "tool": "browser_open", "arguments": { "url": "https://example.com" } }
```

`tool_search` also accepts `{"action":"status"}`, which lists every deferred
family with its member names. A family whose id is its only member's name
appears once, because the family line already names that member. The listing is
browse-only by default, so dispatching an unseen name still needs one exact-name
search; deployments that prefer immediate access can set
`statusGrantsDiscovery: true`. Results are
append-only conversation content and never add native definitions to the
top-level request.

## Measure it

The comparison below is the plugin **off** (the host sends all 71 registered
definitions every request) against the nine-definition default surface used in
that benchmark, over 100 comparable turns in the same local profile:

| Metric | Plugin off | Plugin on | Change |
| --- | ---: | ---: | ---: |
| Visible tools per request | 71 | 9 | −87% |
| Uncached input tokens | 130,122 | 155,823 | +20% |
| Output tokens | 28,532 | 24,418 | −14% |
| Cache-read tokens | 3,133,428 | 663,687 | −79% |
| Mean latency | 45.2 s | 20.9 s | −54% |

Catalog browsing and missing-name probes add uncached input because discovery
results land in history; in that run ordinary file work was roughly neutral on
uncached input and much cheaper on cache reads (it used `glob`/`grep` on the
surface, which the current default list defers). The combined token volume is not a
vendor bill, and `omittedDefinitionTokens` is an estimate, not a net saving.
Numbers are a snapshot of this host's tool mix: a larger catalog makes the cache
saving larger, a task mix that always needs deferred tools still pays discovery.

> [!TIP]
> Re-measure on your own profile with `pnpm run cache-report <session-id>`: it
> reads a real session log and reports per-step cache hits plus every
> request-header change.

## Configure

The default row ships in the bundle patch, and any profile
`cordis.patch.yml` row for this plugin is applied after it:

```yaml
- id: dsh-progressive-tools
  config:
    mode: stable-proxy
    maxResults: 2
    requireDiscovery: true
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

A profile row replaces the bundle row's whole `config` object, so a hand-written
row should carry every field it wants; the management page writes the updated
`alwaysVisible` and `disabledTools` lists into the profile row and keeps that row's
other keys. Family rules improve search without changing the stable
surface:

```yaml
- id: dsh-progressive-tools
  config:
    groups:
      - id: browser
        description: Browser navigation and page interaction
        aliases: [browser, web page, 浏览器]
        include: [browser_*]
      - id: database
        description: Database inspection and queries
        aliases: [database, sql, 数据库]
        include: [db_*, sql_*]
```

Group rules are static config. A broad rule unlocks unrelated names (especially
in `dynamic` mode), and any config edit changes prompt bytes once. See
[configuration](./docs/configuration.md) for every option, wildcard rules,
`skillBindings`, onboarding notes, and the `dynamic` migration.

## Manage tools in the plugin page

Open **Plugins**, then this plugin's entry. This page edits global configuration
for every session. It lists every tool of the current composition, including
tools an agent preset mounts per agent, under **Enabled**, **Deferred**, and
**Disabled**. Each row writes `alwaysVisible` and `disabledTools` through the
profile's configuration editor:

- **Enabled**: the definition is in every request and the tool is called directly.
- **Deferred**: the tool moves to the deferred catalog, where `tool_search`
  finds it and `tool_dispatch` calls it.
- **Disabled**: the tool leaves every model-facing path; the next two sections
  list exactly which paths and which tools this state accepts.

Deferred tools are grouped by function for DSH's own tools and by plugin for
tools that plugins inject. The enabled section stays separate, while the
deferred catalog card contains both those deferred groups and the disabled
subsection. The card, its subgroups, and the disabled subsection collapse
independently; the card and its subgroups start collapsed. A category tick ruler
inside the card tracks the deferred groups, and the compact distribution strip
above the sections summarizes the enabled, deferred, and disabled counts for the
current view.

### Which tools can be disabled

Every tool listed in the page can be disabled except two fixed groups:

- `tool_search` in both modes, plus `tool_dispatch` and `tool_result_read`
  (the last only when `resultBudget` is on) in `stable-proxy` mode, are the
  plugin's own transport. They stay available so discovery and dispatch keep
  working, and the page marks them **Plugin-fixed**.
- Tools registered in a live agent's own scope cannot be hidden by the host.
  They stay directly available, and the page marks them **Agent scope** and
  locks their control.

The Code Mode `run_code` transport is not a selectable tool: the page does not
list it, and the config resolver drops it from `disabledTools`.

Every other row — DSH built-ins, global tools, and tools a preset or plugin
mounts on an ancestor scope — can move to **Disabled**. A row already in
**Enabled** or **Deferred** can be disabled from the same control. With
`autoloadMaxTools` positive, autoload supplies the remaining tools and the page
locks every state control; turn it off to change a state. Disabled entries stay
disabled while autoload is on.

### What disabled does

A disabled tool is not merely removed from the default surface. The plugin
removes the name from:

- the top-level tool list of every request, so the model never receives its
  schema;
- the deferred catalog, so neither `tool_search` nor
  `tool_search action=status` returns it, even for an exact-name query;
- the generated Code Mode SDK bindings and its `tool:<name>` prompt guidance;
- the capability summary when the tool was the only member of its family.

A direct call and `tool_dispatch` fail as if the name were not in the catalog;
in `stable-proxy` mode the routing guard also rejects a disabled name, while
dynamic mode hides it through the restricted view. The list stores exact names only
and wins over `alwaysVisible` patterns and `autoloadMaxTools`, so neither can
re-enable the tool. Disabling a tool that was previously enabled removes its
exact name from `alwaysVisible`; a covering wildcard is rewritten by the page.
The row stays in the **Disabled** section so it can be restored later. A
disabled-only save also reuses the frozen surface, so a tool registered after
the first assembly stays in the catalog instead of being promoted. A page save
preserves stored entries naming fixed or agent-scope tools, so saving from one
agent cannot re-enable that tool for another.

This is model reachability, not uninstallation: the definition stays registered
in the process, so the setting neither unregisters it nor acts as an
authorization boundary; other plugins can still reach the definition through
their own programmatic path. A schema or search result already present in a live
conversation's history cannot be erased; disabling stops new exposure and
rejects calls, while a new session sees nothing. The state applies on the next
request without a restart and may reset the provider prefix cache once, like any
other composition edit.

## Customize tools for one session

The right sidebar's **Tool selection** entry opens the same three-state list for
one session. It inherits the global surface, then overlays explicit choices for
individual tools; it does not edit global configuration. The page uses the same
catalog search and grouping; the deferred catalog card, its subgroups, and the
nested disabled subsection behave as on the global page, and every change is
scoped to the session that opened it. A search query temporarily opens the
catalog and its subgroups and locks the catalog, section, and subgroup toggles;
clearing it restores the previous expansion.

- A compact distribution strip summarizes the current enabled, deferred, and
  disabled counts; the deferred tools and the disabled subsection are collected
  in a catalog card. The session summary stays in place while the session is
  fully inheriting the global configuration, so the first edit does not move the
  list down.
- **Enabled**, **Deferred**, and **Disabled** have the same meaning as above,
  but only within this session. A session can defer a tool that global autoload
  promoted, or enable a globally disabled tool; other sessions keep their
  inherited state.
- A session choice never overrides a fixed plugin tool or an agent-scope tool.
  Those rows stay locked. Global configuration fields other than tool states
  remain global.
- **Use global** removes one tool's session choice, and **Reset all to global**
  removes every session choice. Unoverridden tools follow the global
  configuration again.
- Choices persist as plugin-owned records in that session's log. They survive
  resume, and a forked session inherits the choices recorded at its fork point;
  another session never sees them. Removing the plugin leaves those records
  inert, so sessions fall back to global configuration.
- Search uses the same ranking as `tool_search` and expands matching groups
  while a query is present. Clearing the search returns to the grouped list.
- A session choice takes effect the next time that session prepares its tool
  surface. Like a global edit, it may reset that session's provider prefix cache
  once, without changing another session's prefix.

If saved choices refer to tools that are fixed or unavailable in this session,
the page notes the count and keeps them out of the rows; **Reset all to global**
clears them. The reachability caveats above apply here too: a session choice is
not an authorization boundary, and schemas or search results already in the
conversation's history cannot be erased.

## Security model

- Stable mode narrows the agent-scoped tool view with `tools.restrict()`; the
  registry still registers every tool.
- `disabledTools` removes names from the direct surface, the deferred catalog,
  the capability summary, and that tool's prompt guidance; the monotonic guard
  also denies a direct disabled name. Fixed and agent-scope tools are exempt.
- Per-session choices overlay the same rules for one agent and live in the
  session log; they cannot change global configuration, another session, or a
  fixed or agent-scope tool.
- A monotonic guard denies direct calls to deferred names and allows only
  dispatcher-owned nested execution trees.
- `tool_dispatch` re-enters the ordinary pipeline with the original agent,
  signal, root call identity, and real tool name, so approval, validation,
  timeout, and sandbox policy still apply. It also records the inner call as
  the host's log-only `tool/ptc-dispatch-start` and `tool/ptc-dispatch` pair,
  so client views that reconstruct nested calls can recover the deferred target
  (for example plan previews and image cards) without adding model-visible
  events.

The guard is a routing invariant, not a replacement for approval or sandbox
policy.

## Development

```sh
pnpm install
pnpm run check          # typecheck, lint, tests, build, publint
pnpm peers check
pnpm run cache-report <session-id>
```

The suite includes a real `AgentLoop` request test that asserts discovery leaves
the tool list and system text byte-identical. See
[testing](./docs/testing.md) for suite boundaries and evidence limits,
[architecture](./docs/architecture.md) for the design, and
[CONTRIBUTING](./CONTRIBUTING.md) for change and release rules.

## License

[MIT](./LICENSE)
