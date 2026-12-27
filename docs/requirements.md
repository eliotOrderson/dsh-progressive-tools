# Requirements and invariants

## Problem

DeepSeek Harness sends every registered tool schema in each request. A large or
changing tool list costs input tokens and invalidates the provider prefix cache.
The plugin must keep the first request small, keep later requests byte-stable,
and still route deferred calls through ordinary execution policy.

## Terminology

| Term | Meaning |
| --- | --- |
| Request prefix | Tool definitions and system text that precede conversation history in a request. |
| Stable surface | The frozen set of tool names admitted to an agent's request prefix. |
| Deferred catalog | In-process searchable definitions excluded from the request prefix until discovered. |
| Discovery grant | Authorization created by an exact-name search, a family result, or a Skill binding. |
| Direct-call grant | A discovered or Skill-bound name whose loaded schema may be called directly when `native-call` is enabled. |
| Session overlay | Exact-name tool-state choices recorded in one session log and applied after global configuration. |
| Routing guard | The monotonic execution gate that rejects hidden direct names and admits dispatcher-owned nested calls. |
| Model reachability | Whether the model can see or call a tool; this is neither uninstallation nor an authorization boundary. |
| Presentation metadata | Log-only metadata used to reconstruct discovery state without changing model-visible content. |

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| R1 | The first `AgentLoop` request carries the stable surface; discovery changes history only. An exact `alwaysVisible` name offered by an inherited inclusion is admitted when its provider makes it ready, even after the surface froze. | `agent-loop.spec.ts`, `plugin.spec.ts`, `tool-web.spec.ts` |
| R2 | `tool_search` returns bounded exact definitions with flat parameter structure, optional parameter descriptions and family data; an unseen name cannot be guessed. | `catalog.spec.ts`, `render.spec.ts`, `plugin.spec.ts` |
| R3 | `tool_dispatch` resolves the exact target and re-enters the ordinary execution pipeline with the original agent, signal, and root call identity. | `plugin.spec.ts` |
| R4 | Enabled, deferred, and disabled states apply globally through configuration and per session through the session log. | `plugin.spec.ts`, `session-tools.spec.ts` |
| R5 | Disabled names leave every model-facing path; fixed and agent-scope names stay locked. | `plugin.spec.ts`, `session-tools.spec.ts` |
| R6 | Invalid configuration fails loudly; adopted writes take effect without a plugin restart and may reset the prefix once. | `pnpm run check`, `remote.spec.ts` |
| R7 | Cleanup removes listeners, guards, and restrictions; session records remain inert after unload. | `plugin.spec.ts`, `session-tools.spec.ts` |
| R8 | Native-root compositions with PTC program tools preserve schema, policy, result, and durable nested-call records. A PTC root registry is not supported because DSH `0.3.0-rc.4` and `0.3.0-rc.5` expose no public API for its bindings. | `plugin.spec.ts`, `remaining.spec.ts` |
| R9 | The default mode set (`mode: [stable-proxy, native-call]`) enables native-call behavior: model-visible declarations stay unchanged, deferred names are listed in the system prompt without loading definitions, only search-loaded or Skill-bound names execute directly, and `tool_dispatch` remains available for the dispatcher route. Direct admission resolves definitions from the Agent's current view, including per-Agent registries mounted in an ancestor scope. It requires a host exposing the current `ToolsService.setInjected` admission contract; the plugin applies the bundled host patch on load unless `autoPatchHost` is false, and rejects incompatible configuration. The plugin declares DSH `0.3.0-rc.4` and `0.3.0-rc.5` compatibility in `engines.dsh` with matching core peer ranges. `mode: [stable-proxy]` provides the dispatcher-only fallback. | `agent-loop.spec.ts`, `plugin.spec.ts`, `tool-web.spec.ts`, `host-patch.spec.ts` |
| R10 | Host patch selection is keyed by exact DSH and dsh-tools version pairs. The version-neutral patch currently covers `0.3.0-rc.4` and `0.3.0-rc.5`; an unknown pair fails before writing unless `--force` selects the latest known patch. A host carrying the bundled v1 or marker-2 patch is migrated automatically, with the recovered originals backed up; a host matching no bundled legacy patch is refused. | `host-patch.spec.ts` |
| R11 | An Agent-visible tool change that emits no `tools/change`, such as provider readiness, rebuilds the deferred catalog. A hidden tool leaves search, direct-call admission, and dispatch; an available tool becomes discoverable again. | `plugin.spec.ts` |

## Invariants

1. Discovery never changes the request prefix for an unchanged composition.
2. When `native-call` is enabled, only a schema-loaded direct-call grant or a Skill-bound name may execute directly, the dispatcher remains available as an alternative, and the host must expose the direct-call admission API. With only `stable-proxy` enabled, a hidden tool cannot be called directly; dispatch is the only route.
3. Deferred execution uses the target tool's pipeline and policy.
4. Global edits affect other sessions; a session overlay affects only its agent.
5. Disabled names are absent from model reachability, not unregistered.
6. The routing guard is not an authorization boundary.

## Non-goals

- Uninstalling tools, revoking credentials, or replacing host approval and
  sandbox policy.
- Erasing schemas or search results already committed to conversation history.
- Migrating host session files or controlling provider cache behavior.
- Preserving a prefix across deliberate configuration, composition, or session
  tool-choice changes.
