<div align="center">
  <img src="./assets/icon.svg" width="80" height="80" alt="DSH Progressive Tools icon">
  <h1>DSH Progressive Tools</h1>
  <p><strong>Keep the request prefix small and byte-stable. Discover every other tool on demand.</strong></p>
  <p>
    <a href="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml"><img src="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./package.json"><img src="https://img.shields.io/github/package-json/v/eliotOrderson/dsh-progressive-tools" alt="version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="license"></a>
    <img src="https://img.shields.io/badge/host-0.3.0--rc.4-blue.svg" alt="host 0.3.0-rc.4">
    <img src="https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-brightgreen.svg" alt="Node 24.22.3 or 26.13.1">
  </p>
  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="./docs/requirements.md">Requirements</a> ·
    <a href="./docs/configuration.md">Configuration</a> ·
    <a href="./docs/architecture.md">Architecture</a> ·
    <a href="./docs/migration.md">Upgrade</a> ·
    <a href="./docs/troubleshooting.md">Troubleshooting</a> ·
    <a href="./README.zh-CN.md">中文</a>
  </p>
</div>

DeepSeek Harness sends every registered tool definition on every request, and
changing that list invalidates the provider prefix cache. This plugin boots the
same composition with a small stable surface and keeps the complete catalog in
process memory; discovered calls still run through the ordinary Harness
pipeline.

**For profiles that register dozens of tools.** In this repository's 100-turn
benchmark, 71 registered tools became 9 definitions on the wire, with the prefix
unchanged across discovery. That run used the then-default nine-definition
surface; the current bundle default is the list under Configure.

<p align="center">
  <img src="docs/assets/tool-page.png" alt="The plugin's own page in Plugins: the composition's tools grouped into enabled, on-demand, and disabled, each with a three-state control" width="880">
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
`@everclear077/dsh-progressive-tools` package ends at `0.6.0` and targets host
`0.1.7-rc.2`. Requirements: Node.js `^24.22.3` or `>=26.13.1`, and host
`0.3.0-rc.4` with its exact core peer versions and a native tool root registry;
a PTC root registry is not supported because its bindings are not exposed
through `ctx.tools`. The unscoped npm name `dsh-progressive-tools` belongs to
another account.

Then open **Plugins** and this plugin's entry to set each tool's state. The
composed layer must contain one `dsh-progressive-tools` row; the dump command
above confirms it.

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
keeps ordinary work calls direct — `read`, `write`, `edit`, `bash`,
`web_search`, `todo_write`, `skill`, and `ask_user_question` — because a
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
appears once. The listing is browse-only by default, so dispatching an unseen
name still needs one exact-name search; deployments that prefer immediate
access can set `statusGrantsDiscovery: true`. Results are append-only
conversation content and never add native definitions to the top-level
request.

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
results land in history. The combined token volume is not a vendor bill, and
`omittedDefinitionTokens` is an estimate, not a net saving. Re-measure on your
own profile with `pnpm run cache-report <session-id>`; it reads a real session
log and reports per-step cache hits plus every request-header change.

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
`alwaysVisible` and `disabledTools` lists into the profile row and keeps that
row's other keys. Group rules, wildcards, `skillBindings`, and every option are
documented in [configuration](./docs/configuration.md).

## Manage tools in the plugin page

Open **Plugins**, then this plugin's entry. This page edits global configuration
for every session. It lists every tool of the current composition, including
tools an agent preset mounts per agent, under **Enabled**, **Deferred**, and
**Disabled**. Each row writes `alwaysVisible` and `disabledTools` through the
profile's configuration editor:

- **Enabled**: the definition is in every request and the tool is called directly.
- **Deferred**: the tool moves to the deferred catalog, where `tool_search`
  finds it and `tool_dispatch` calls it.
- **Disabled**: the tool leaves every model-facing path.

A search field above the sections filters and ranks every tool with the same
engine as the session page: name, description, group aliases, and Chinese
terms. Sections lock open while a query is active and restore their previous
collapse state when it is cleared.

Deferred tools are grouped by function for DSH's own tools and by plugin for
tools that plugins inject. The deferred catalog card contains those groups and
the disabled subsection; its toggles collapse independently, and the card and
its subgroups start collapsed. `tool_search` and plugin transport tools are
fixed; tools registered in a live agent's scope are locked, and the page
describes both kinds. Disabling removes a name from the direct surface, the
deferred catalog, Code Mode bindings, guidance, and the capability summary; it
is model reachability, not uninstallation or an authorization boundary. For
full save, autoload, wildcard, and ignored-entry rules, see
[configuration](./docs/configuration.md#tool-states-and-plugin-page).

## Customize tools for one session

Open a conversation and choose **Tool selection** in the right sidebar. The page
starts from the global surface and then overlays explicit choices for individual
tools; it never edits global configuration or changes another session.

<p align="center">
  <img src="docs/assets/session-tools.png" alt="The right sidebar's Tool selection page for one session: a session-only override row with three-state controls, session-scoped counts, and the deferred catalog card" width="560">
</p>

*The per-session page in the right sidebar; this capture uses the Chinese UI and shows one deferred tool enabled and one globally enabled tool disabled only for this session.*

The page uses the same catalog search and grouping as the global page. A
session can enable, defer, or disable an editable tool; fixed plugin tools and
agent-scope tools stay locked. **Use global** removes one choice, and **Reset
all to global** removes all choices. Choices persist as plugin-owned records in
that session's log, survive resume, are inherited at a fork point, and remain
inert after the plugin is removed. A choice takes effect the next time the
session prepares its tool surface and may reset that session's prefix once.
See [per-session tool choices](./docs/configuration.md#per-session-tool-choices)
for reserved-name and search behavior.

## Security model

- Stable mode narrows the agent-scoped tool view with `tools.restrict()`; the
  registry still holds every tool definition.
- A monotonic routing guard denies direct calls to hidden names and admits only
  dispatcher-owned nested calls. `tool_dispatch` re-enters the real tool's
  pipeline with the original agent, signal, root call identity, and tool name,
  so approval, validation, timeout, and sandbox policy still apply.
- Disabled tools and session choices are model reachability settings, not
  authorization boundaries. Schemas or search results already in conversation
  history cannot be erased.

The full invariant list is in [requirements](./docs/requirements.md#invariants);
nested host dispatch records and client reconstruction are in
[architecture](./docs/architecture.md#dispatch).

## Development

Run `pnpm install`, `pnpm run check`, and `pnpm peers check`; see
[CONTRIBUTING](./CONTRIBUTING.md) for change and release rules and
[testing](./docs/testing.md) for suite boundaries and evidence limits.

## License

[MIT](./LICENSE)
