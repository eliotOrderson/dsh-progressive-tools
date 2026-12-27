# Upgrade guide

## Upgrade to 0.13.2

A host carrying the v1 or marker-2 stable-direct patch is migrated
automatically. The load path and `pnpm run patch:host` reverse the bundled
legacy patch, verify the current patch against the recovered originals, back
up those originals, and write the current contract; restart DSH once
afterward. A host that matches no bundled legacy patch still requires copying
the original files back from its `.stable-direct-backup-*` directory and
restarting DSH.

## Upgrade to 0.13.1

The host patch carries contract version 3: `ToolsService.setInjected` resolves
definitions from the Agent's current view and reports the resolved names on the
returned disposer. A host carrying an earlier patch exposes `setInjected` but
not `stableDirectVersion = 3`; the plugin does not silently use the old
admission semantics. This includes the marker-2 patch that stored definitions
without reporting which names it resolved. Upgrade to 0.13.2 for automatic
migration. `mode: [stable-proxy]` continues to work without the host patch.

## Upgrade to 0.13.0

This release changes the configuration shape and removes the old dynamic mode.
It adds support for DSH `0.3.0-rc.5` while retaining `0.3.0-rc.4`. Both host
releases use the same bundled host patch, and the plugin's `engines.dsh` and
core peer ranges cover both.

- `mode` is now an array of one or both modes. The default is
  `[stable-proxy, native-call]`, which enables direct calls and keeps the
  dispatcher available; together these modes reproduce the previous hybrid
  behavior. The earlier `hybrid` and `direct-calls` names are rejected. A
  configuration without a mode uses that default. To keep the dispatcher-only
  behavior from 0.12.1, set `mode: [stable-proxy]`.
- `mode: dynamic` and its activation, eviction, and retention options
  (`activationGroupLimit`, `maxActiveGroups`, `maxActiveToolTokens`,
  `retentionTurns`) are removed. Choose a mode set from the two remaining
  modes. Old v1
  activation snapshots are no longer replayed.
- Existing sessions can still restore their recorded discovery state, but
  earlier releases did not record direct-call grants. After enabling
  `native-call` in the mode set, search a tool again before calling it directly.
  Skill grants are restored from the Skill calls recorded in the session.
- `requireDiscovery: false` works in every mode because `native-call` retains
  the dispatcher. `legacyResults: true` remains valid only with
  `mode: [stable-proxy]`; using it with a mode set that includes `native-call`
  fails configuration with a message that names the fallback mode.
- `tool_search` now takes only the required `query` and the optional
  `tool_schema` and `family` switches. The `reload`, `action`, and `max_results`
  parameters are removed; search uses the configured `maxResults` (default 2).
  The `status` listing and `statusGrantsDiscovery` option are removed; the
  system prompt name list and family rows cover browsing. Use
  `tool_schema: true` to force a full definition and include parameter
  descriptions, and `family: true` to include family rows and their marker
  legend. Both default to false. Search result envelopes keep
  `action: 'search'` for compatibility.

Direct calls require the host `ToolsService.setInjected` API. The first load on
an unpatched host applies the bundled host patch and requires a restart;
read-only installations can set `autoPatchHost: false` and apply the patch
explicitly. `mode: [stable-proxy]` does not need that API.

Both patch paths keep the original files in a hidden
`.stable-direct-backup-*` directory inside the patched package and report that
path. Copy those files back and restart DSH to roll back the host patch.

## Upgrade to 0.12.1

Reinstall from the new release asset, or `link:` the 0.12.1 checkout, and
restart the host so the plugin reloads. No profile or session migration is
required. The fix lets an exact `alwaysVisible` tool offered by an inherited
inclusion stay available when its provider becomes ready after the first stable
freeze, so `web_search` no longer disappears after a restart on a ready route.
Tools registered after the freeze still enter the deferred catalog only.

## Upgrade to 0.12.0

Reinstall from the new release asset, or `link:` the 0.12.0 checkout. No profile
or session migration is required: the package name, composition entry id,
public exports, and wire protocol strings are unchanged. The capability summary
now lists deferred member tool names and the discovery prompt is shorter, so an
existing session may observe one stable-prompt prefix change when the plugin
reloads. Search, status, dispatch, and stored discovery records keep working.

## Upgrade to 0.11.0

This release targets host `0.3.0-rc.4` and requires Node.js `^24.22.3` or
`>=26.13.1`. It uses a native root registry. A PTC root registry is not
supported: DSH `0.3.0-rc.4` exposes only `run_code` through `ctx.tools` and no
public API for a PTC root's bindings, so the plugin detects that root and
leaves the tool surface and SDK unchanged.

`capabilitySummaryCharacters` now defaults to `4000`. A hand-written profile
row replaces the bundle row's whole `config` object; add the field to that row
if you want a different budget.

## Upgrade to 0.10.0

Reinstall from the new release asset, or `link:` the 0.10.0 checkout. No profile
edit and no session migration are needed: the package name, composition entry
id, public exports, wire protocol strings (`dsh-progressive-tools/v1`–`v3`), and
definition ids are unchanged, so repeat compaction keeps working across the
upgrade and a stored session still replays.

Search results can differ from 0.9.1 for the same query. Queries drop common
English function words, a built-in alias table expands Chinese phrases and
common English paraphrases into tool vocabulary, and a family label matches on
word boundaries including its plural forms. An identifier-shaped query with no
catalog name hit now returns nothing instead of padding `maxResults` with
shared-token matches, so a caller that relied on those near misses should search
the exact name. The discovery prompt additionally asks for a catalog search
before the model reports a capability as missing.

## Upgrade to 0.9.1

Search results no longer carry the `@name@fingerprint` marker, and repeat
detection reads presentation metadata. Sessions created before 0.9.1 have no
recorded definition ids, so the first search after the upgrade re-sends each
definition once; later searches compact as before. The host baseline stays
`0.2.2-rc.5`.

## Upgrade to 0.9.0

### Package and entry rename

The package is now `@mr.robot/dsh-progressive-tools` and the composition entry
id is `dsh-progressive-tools`; the old package name and the
`progressive-tools` entry id were removed. Do not keep both installed: the two
entries would register the same `progressiveTools` service, and whichever loads
second fails at boot.

1. Back up the profile's `package.json` and `cordis.patch.yml`.
2. Remove the old package:
   `dsh plugin --profile web remove @everclear077/dsh-progressive-tools`.
3. Install the new one: `dsh plugin --profile web add
   https://github.com/eliotOrderson/dsh-progressive-tools/releases/latest/download/dsh-progressive-tools.tgz`
   for a release tarball, `link:<checkout>` for a source checkout, or
   `npm:@mr.robot/dsh-progressive-tools@<version>` once it is published. The CLI
   reconciles
   `dsh.profile.bundles` after the pnpm run, so confirm the new name is listed
   and the old one is gone.
4. In `cordis.patch.yml`, rename `- id: progressive-tools` to
   `- id: dsh-progressive-tools`. An old row is ignored with
   `patch: entry "progressive-tools" not found`, and the plugin then runs the
   bundle defaults instead of your config.
5. Check `$DSH_HOME/cordis.patch.yml` for the old id as well, then restart the
   host.

Wire protocol strings (`dsh-progressive-tools/v*`) did not change, so existing
session discovery records still replay; only the composition identity moved.

### Search output

The model-facing search body is compact plain text with flat `path: type` rows
for nested parameters and no JSON schema. The canonical value stays JSON for
programs and resume. Plain-text records cannot be parsed as JSON, so resume
state comes from presentation metadata, including nested `tool/ptc-dispatch`
metadata.

### Default direct surface

The bundle patch now defaults `alwaysVisible` to `read, edit, bash, skill,
write, web_search, todo_write, ask_user_question`. A profile row that sets its
own `alwaysVisible` keeps that list; the plugin page writes `alwaysVisible` and
`disabledTools` into the profile row. The latter defaults to an empty list and
is safe to omit. Tools registered in an agent's own scope are always direct and
are marked fixed on the page.

### Dispatch call shape

Calls take the target name in the required top-level `tool` field, for example
`{"tool": "browser_open", "arguments": {...}}`. `arguments` is optional and
defaults to an empty object. The former top-level `name` field is rejected; an
unwrapped legacy inner envelope may still use it, and `legacyResults: true`
restores output envelopes only, not the input shape.

## Upgrade to 0.8.0

This release requires host runtime `0.2.2-rc.5`. The former baselines
(`0.1.7-rc.2`, `0.1.5-rc.1`) are no longer accepted, and later prereleases are
outside the exact tested core peer versions. Existing option names and defaults
are retained, but the next release changes the default direct surface (see the
changelog). Host `deferLoading` stays on tools already on the stable surface;
deferred catalog tools remain absent from the assembled request.

### Upgrade sequence

1. Record the host version, plugin commit/tag, and profile configuration.
2. Back up session data with the host's supported storage procedure.
3. Upgrade the host and profile composition together to the required baseline.
4. Install the package (`link:` from a checkout, or the npm release) and inspect
   `--dump-config`.
5. Start a fresh session, run the discovery smoke test, then test a restored
   session separately.

An upgrade can change prompt bytes and incur a new cache prefix. The stability
guarantee applies to subsequent discovery within an unchanged composition.

### Session boundaries

Replay reads `session.snapshotEvents()` and current `tool/ptc-dispatch` records;
historical `tool/code-dispatch` records are understood when host migration
retains them as ignorable events. The plugin does not migrate host session files
or guarantee that an arbitrary old session opens in the new host. Code bindings
and transport names must match the current runtime.

### Search and dispatch values

The default search value is `dsh-progressive-tools/v3`: it omits the cumulative
discovery list, catalog estimates, and repeated per-match family tables. Resume
metadata still stores the cumulative names, and readers of old v2/v1 records are
unchanged.

The default dispatch value is `dsh-progressive-tools/dispatch-v2`: programs
should read `.value`; `.content` is no longer on that object. Direct calls
still show the target rendering.

`legacyResults: true` restores both previous output envelopes.
`repeatDefinitions: full` always returns schemas. `resultBudget: false` (the
default) disables model-text budgeting and `tool_result_read`. `profile: default`
keeps the previous always-visible list; `autoloadMaxTools: 0` keeps small
catalogs deferred. `familyDiscovery: matched` is the opt-in narrowing of family
discovery; the default remains `family`.

### Rollback

Restore a known-working host/plugin pair and its recorded profile config. Keep
upgraded session data separate from the backup. Disabling this plugin removes
its routing guard and tool-surface restriction but does not revoke the
underlying tools' credentials or permissions.
