<div align="center">
  <img src="./assets/icon.svg" width="80" height="80" alt="DSH Progressive Tools icon">
  <h1>DSH Progressive Tools</h1>
  <p><strong>Keep the request prefix small and byte-stable. Discover every other tool on demand.</strong></p>
  <p>
    <a href="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml"><img src="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./package.json"><img src="https://img.shields.io/github/package-json/v/eliotOrderson/dsh-progressive-tools" alt="version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="license"></a>
    <img src="https://img.shields.io/badge/host-0.3.0--rc.4%20%7C%200.3.0--rc.5-blue.svg" alt="host 0.3.0-rc.4 or 0.3.0-rc.5">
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
`https://github.com/eliotOrderson/dsh-progressive-tools/releases/download/v0.13.2/mr.robot-dsh-progressive-tools-0.13.2.tgz`.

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
`0.3.0-rc.4` or `0.3.0-rc.5` with matching core peer versions and a native tool root registry;
a PTC root registry is not supported because its bindings are not exposed
through `ctx.tools`. The unscoped npm name `dsh-progressive-tools` belongs to
another account.

Then open **Plugins** and this plugin's entry to set each tool's state. The
composed layer must contain one `dsh-progressive-tools` row; the dump command
above confirms it.

The default `mode: [stable-proxy, native-call]` requires the host patch in
[`patches/@deepseek-ai__dsh-tools.stable-direct.patch`](./patches/@deepseek-ai__dsh-tools.stable-direct.patch):
the version table maps both the `0.3.0-rc.4` and `0.3.0-rc.5` DSH/dsh-tools
pairs to the same diff. The plugin's `engines.dsh` and core peer ranges cover
the same two host releases.
Neither host exposes the direct-call admission API. The plugin applies the
bundled patch at load when the current admission contract is missing, provided
`autoPatchHost` is true (the default), then requires a DSH restart. Set
`mode: [stable-proxy]` for the dispatcher-only fallback; it needs no host patch.
No separate patch download or terminal command is needed.

Set `autoPatchHost: false` to disable automatic host changes. From this
checkout, apply the same patch manually with:

```sh
pnpm run patch:host
pnpm run patch:host -- --dry-run
pnpm run patch:host -- --root /path/to/@deepseek-ai/dsh
```

The helper is pure Node and needs no external `patch` command. It resolves the
host from `--root`, `DSH_ROOT`, `DSH_INSTALL_DIR`, module resolution of
`@deepseek-ai/dsh`, then the legacy `$DSH_HOME` (default `~/.dsh`)
`profiles/node_modules` layer. It checks the DSH/dsh-tools version pair, backs up the
patched files, applies the patch, and verifies it. Restart DSH after it
succeeds. It replaces files atomically and refuses targets that are symbolic
links or resolve outside the package.

Both the helper and the automatic load path write a hidden
`.stable-direct-backup-*` directory inside the patched package with the
original files at their relative paths. The helper prints `Backup: <path>`; the
automatic path includes the same path in its restart error. To roll back, copy
those files back over the host package and restart DSH.

A host patched by 0.13.0 or earlier is migrated automatically: both paths
reverse the bundled legacy patch, verify the current patch against the
recovered originals, back up those originals, and write the current contract.
Restart DSH once after migration. Only a host that matches no bundled legacy
patch needs the manual restore above.

At runtime the plugin takes the running host from DSH's own profile
`installAnchor`. This is exact even with multiple Linux, macOS, or Windows
installations and needs neither `DSH_ROOT` nor a shared
`profiles/node_modules` layer. If that context is unavailable, it falls back
to `DSH_INSTALL_DIR`, resolution of `@deepseek-ai/dsh` through the host's
module loader, and the legacy shared layer. The automatic path still requires
one restart.

## Why

Every visible tool definition consumes input tokens on every request, and
changing that list later reduces context-cache reuse. Progressive disclosure
needs both properties at once: a small first request and a byte-stable tool and
system prefix on later requests. The default `mode: [stable-proxy, native-call]`
enables both modes; together they reproduce the previous hybrid behavior and
provide that contract. Set `mode: [stable-proxy]` for the dispatcher-only
fallback:

<p align="center">
  <img src="docs/assets/stable-proxy-flow.svg" alt="stable-proxy flow: complete registry in process memory splits into a deferred catalog and a frozen request surface; three call paths then either skip to the ordinary pipeline, search then dispatch, or stop at the monotonic guard" width="920">
</p>

*The diagram shows the dispatcher-based stable-proxy fallback. Direct calls keep
the same frozen surface and are also available in `tool_dispatch`.*

Search changes conversation history, not the top-level tool list. Approval,
guards, argument validation, timeout wrappers, result policy, deferred context,
and cancellation still run for the selected real tool. The default surface
keeps ordinary work calls direct — `read`, `write`, `edit`, `bash`,
`web_search`, `todo_write`, `skill`, and `ask_user_question` — because a
search-then-dispatch round for them costs more than their schemas.

## Use

In the default `mode: [stable-proxy, native-call]`, the visible surface contains `tool_search`,
`tool_dispatch`, the `alwaysVisible` tools that exist in the composition, and the
host's Code Mode transport when the active tool mode needs it. Everything else is
deferred. A tool that a per-Agent registry hides, such as one gated by provider
readiness, leaves the catalog on the next prepare even when the host emits no
`tools/change`; it becomes searchable again when it returns. That
membership change can alter the deferred name list in the system prompt once,
but never adds a top-level declaration. The stable-proxy fallback
(`mode: [stable-proxy]`) keeps the same dispatcher-only path but does not admit
direct calls. Discovery takes a required task-oriented query:

```json
{ "query": "browser navigation" }
```

The system prompt lists deferred tool names. Search returns compact plain
text, one signature per match. Family lines, their marker legend, and parameter
descriptions are opt-in.

```text
wait_agent(timeout_ms?: integer) — Wait for input at your next step, including agent messages. Pending input is delivered later.
send_message(agent: string, message: string) — Send a message to an agent. Returns delivery confirmation.
```

`?` marks an optional parameter and enums render as `"a" | "b"`. A definition
already shown earlier in the session returns as a signature only. Complex
parameter trees are flattened into indented `path: type` lines, never JSON.
`tool_schema: true` returns a full definition even when it was already shown
and adds parameter descriptions to every line. `family: true` adds the family
line and marker legend. Both default to false. The canonical result value stays
JSON for programs and resume. Search results are append-only conversation
content and never add native definitions to the top-level request.

`tool_dispatch` takes the exact name in `tool` and the target's own parameters in
`arguments`; omit `arguments` when the target has none. It is available in both
modes:

```json
{ "tool": "browser_open", "arguments": { "url": "https://example.com" } }
```

### Direct calls

The default `mode: [stable-proxy, native-call]` enables direct calls and keeps
`tool_dispatch`. The system
prompt lists deferred tool names without loading their schemas. The plugin
applies its bundled host patch automatically if the current admission contract is missing,
then requires a DSH restart. The model calls a search-loaded full match
directly on the next step or dispatches it; the top-level tool list stays
unchanged, the system prompt stays cache-stable, and no provider deferred-tool
protocol is needed. Name-only family siblings
still need an exact-name search before a direct call, but discovery already makes
them dispatchable. Disabled tools stay rejected, and
Skill-bound tools are callable through their Skill contract. Same-step discovery
and a direct call are not supported. See
[configuration](./docs/configuration.md#direct-calls) for the host requirement
and incompatible options.

This is not DSH's native `tool-addition` protocol. It is a possession-style
(夺舍) execution admission: the model never receives a new top-level tool
declaration, but the host admits an already loaded name. Native `tool-addition`
changes the effective tool set and lets DSH append a `tool-addition` record to
a developer message. Set `mode: [stable-proxy]` for the dispatcher-only fallback.

| | `mode: [stable-proxy, native-call]` (default) | DSH native `tool-addition` |
| --- | --- | --- |
| Request tool declarations | Unchanged | Follow the effective tool set |
| System prompt | Lists deferred tool names; definitions stay out of the request | The protocol changes declarations instead of injecting a name list |
| Activation | `tool_search` returns the schema; the host admits the loaded name | DSH appends `tool-addition`; a supporting provider activates the declared tool through `deferLoading` |
| Execution | The tool is undeclared; the host admits it | The tool is declared and executes normally |
| Host patch | Needed (`ToolsService.setInjected`) | Not needed |
| Stable prefix | Top-level tools and system text stay byte-identical | Declarations change; cache behavior depends on provider `toolUpdate` support |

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

Family expansions and missing-name probes add uncached input because discovery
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
    mode: [stable-proxy, native-call]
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
  finds it and the next step can call it directly or dispatch it through
  `tool_dispatch`; in `mode: [stable-proxy]`, `tool_dispatch` is the only route.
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
deferred catalog, Code Mode bindings, guidance, and the deferred name list; it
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

- The frozen surface narrows the agent-scoped tool view with `tools.restrict()`; the
  registry still holds every tool definition.
- A monotonic routing guard denies direct calls to hidden names. Direct-call
  mode admits only a search-loaded or Skill-bound name through the host's
  per-agent admission set; the dispatcher available in every mode set admits only
  dispatcher-owned nested calls. `tool_dispatch` re-enters the real
  tool's pipeline with the original agent, signal, root call identity, and tool
  name, so approval, validation, timeout, and sandbox policy still apply.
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
