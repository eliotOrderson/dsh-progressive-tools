# Troubleshooting

| Symptom | Check and recovery |
| --- | --- |
| Plugin absent from config dump | Verify the selected profile, source build authorization, and bundle installation; restart that profile. |
| Host rejects the plugin as incompatible | Install a plugin release whose requirements accept the host (`0.3.0-rc.4` or `0.3.0-rc.5`); align the host/plugin pair instead of suppressing the check. |
| Host patch cannot locate DSH | Launch the plugin through a DSH profile so it can use the profile's `installAnchor`; for an embedding or custom launcher, set `DSH_ROOT` or `DSH_INSTALL_DIR` to the `@deepseek-ai/dsh` package directory. |
| Type/import errors after host upgrade | Compare the host and core peer versions with the plugin's supported `0.3.0-rc.4` / `0.3.0-rc.5` range; align the pair rather than suppressing type checks. |
| Duplicate `tool_search` registration | Remove duplicate discovery plugins or configure distinct search and dispatch names. |
| Empty catalog | Verify providers registered their tools in this agent's scope. Tools already directly visible are excluded from the deferred catalog. |
| Search returns no match | Query an exact name or shorter capability words, use `family: true` for sibling names, and add explicit groups and multilingual aliases for recurring vocabulary gaps. |
| Dispatch says “has not been discovered” | Search the exact name once before dispatch; the successful result makes that name dispatchable. |
| Dispatch says “not in the deferred catalog” | Check whether the tool is directly visible, unregistered, listed in `disabledTools`, or restricted by another policy. In the default mode set, search the exact name and call it on the next step. |
| A tool is absent from search and dispatch | Check `disabledTools` and the page's Disabled section. A plugin-fixed tool or an agent-scope tool in that list is ignored because it cannot be fully hidden. |
| Hidden name is denied directly | In the default mode set, search the exact name first and call the loaded match on the next step, or use `tool_dispatch`. In the dispatcher-only fallback, use `tool_dispatch`. |
| A discovered tool still fails approval or validation | Inspect the underlying tool's policy and arguments. Discovery does not bypass execution controls. |
| `run_code` or SDK assembly fails | Check host PTC configuration and its loaded runtime language; test native presentation to isolate the provider. |
| Prefix changes | Confirm no config, registry, visible definition, or other system section changed; a session tool choice or deliberate config edit may reset it once. |
| Discovery is lost after resume | Check the retained search metadata/PTC records and host migration. A missing historical log cannot be reconstructed by the plugin. |

## Useful diagnostics

```sh
node --version
pnpm --version
dsh --profile web --dump-config
```

For a source checkout, also run `pnpm peers check` and `pnpm run check`.
Provide the plugin commit/tag, host version, presentation mode, minimal group
configuration, exact tool names, reproduction steps, and error code. Redact
credentials, private arguments, and sensitive config before sharing logs.
Report exploitable routing or policy issues privately to the maintainer instead of
opening a public issue with reproduction details.
