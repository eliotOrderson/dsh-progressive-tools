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
| Session overlay | Exact-name tool-state choices recorded in one session log and applied after global configuration. |
| Routing guard | The monotonic execution gate that rejects hidden direct names and admits dispatcher-owned nested calls. |
| Model reachability | Whether the model can see or call a tool; this is neither uninstallation nor an authorization boundary. |
| Presentation metadata | Log-only metadata used to reconstruct discovery state without changing model-visible content. |

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| R1 | The first `AgentLoop` request carries the stable surface; discovery changes history only. An exact `alwaysVisible` name offered by an inherited inclusion is admitted when its provider makes it ready, even after the surface froze. | `agent-loop.spec.ts`, `plugin.spec.ts`, `tool-web.spec.ts` |
| R2 | `tool_search` returns bounded exact definitions plus family and status data; an unseen name cannot be guessed. | `catalog.spec.ts`, `render.spec.ts`, `plugin.spec.ts` |
| R3 | `tool_dispatch` resolves the exact target and re-enters the ordinary execution pipeline with the original agent, signal, and root call identity. | `plugin.spec.ts` |
| R4 | Enabled, deferred, and disabled states apply globally through configuration and per session through the session log. | `plugin.spec.ts`, `session-tools.spec.ts` |
| R5 | Disabled names leave every model-facing path; fixed and agent-scope names stay locked. | `plugin.spec.ts`, `session-tools.spec.ts` |
| R6 | Invalid configuration fails loudly; adopted writes take effect without a plugin restart and may reset the prefix once. | `pnpm run check`, `remote.spec.ts` |
| R7 | Cleanup removes listeners, guards, and restrictions; session records remain inert after unload. | `plugin.spec.ts`, `session-tools.spec.ts` |
| R8 | Native-root compositions with PTC program tools preserve schema, policy, result, and durable nested-call records. A PTC root registry is not supported because DSH `0.3.0-rc.4` exposes no public API for its bindings. | `plugin.spec.ts`, `remaining.spec.ts` |

## Invariants

1. Discovery never changes the request prefix for an unchanged composition.
2. A hidden tool cannot be called directly; dispatch is the only route.
3. Deferred execution uses the target tool's pipeline and policy.
4. Global edits affect other sessions; a session overlay affects only its agent.
5. Disabled names are absent from model reachability, not unregistered.
6. The routing guard is not an authorization boundary.

## Non-goals

- Uninstalling tools, revoking credentials, or replacing host approval and
  sandbox policy.
- Erasing schemas or search results already committed to conversation history.
- Migrating host session files or controlling provider cache behavior.
- Preserving a prefix across deliberate configuration, composition, or dynamic
  activation changes.
