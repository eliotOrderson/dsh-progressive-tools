# Native-call deferred-tools prompt

Status: implemented. The runtime generator is the source of truth; this page
records the default native-call prompt and the tool descriptions.

The example uses the current deferred catalog from this session: 61 tools in 24
families. Top-level callable tools remain separate declarations; they are not
repeated in the deferred list.

## 1. Discovery section (`dsh-progressive-tools:discovery`)

```text
Only the common tools are callable initially. Deferred tools are listed by name below; a missing entry is not proof that a capability is unavailable.

Use tool_search when the request names an unfamiliar resource or needs a capability outside the visible tools. Use the deferred tool's exact name when the list names it; otherwise use task-oriented keywords from the request. A search result loads definitions into the conversation; it does not run the target tool. When a search returns a full definition, call that tool directly on the next step; if a direct call is unavailable, dispatch the same exact name and arguments with tool_dispatch. Do not probe or substitute bash or another general tool. Search before guessing, before saying a capability is missing or must be installed, and before declaring a capability class unavailable. Names from the deferred list, a Skill, or an error message must still be discovered before calling or dispatching; do not search a name you invented just to confirm it exists.

Skill bindings supply the call contract for their families (none configured).
```

The family-discovery paragraph was removed from the prompt. Family membership is
still discovered, but it is displayed only when the model asks for it with
`family: true`; the parameter description carries that contract.

## 2. Deferred tools section (`dsh-progressive-tools:deferred-tools`)

```text
The following deferred tools are available via tool_search. Their schemas are NOT loaded. Use tool_search with the tool's exact name to load its schema before calling it. The tools are:
browser_click
browser_close
browser_console
browser_evaluate
browser_find
browser_hover
browser_navigate
browser_network
browser_network_request
browser_press
browser_screenshot
browser_scroll
browser_snapshot
browser_tabs
browser_type
browser_wait
cordis_inspect
create_goal
edit
enter_worktree
exit_worktree
get_goal
glob
grep
ide_execute_command
ide_get_diagnostics
ide_get_diagnostics_by_files
ide_lsp
job_kill
job_list
job_output
list_agents
list_subagent_models
live_compact_context
plugin_manager
present
read_image
read_page
schedule_create
schedule_edit
schedule_list
schedule_view
send_message
session_event_read
session_event_search
session_event_trace
session_search
session_trace
ssh_cluster
ssh_download
ssh_exec
ssh_list
ssh_tunnel
ssh_upload
subagent
subagent_fork
update_goal
wait_agent
web_fetch
workflow
x_search

When the step in front of you is one that an entry in this list is made for, and that tool is not loaded yet, load it as your next step. That holds even if you could do the step another way, with a general tool or in a plain-text reply. Loading runs nothing: it brings the tool's definition into the conversation, and you choose how to do the step once you have read it.
```

The list is alphabetical and one name per line. The discovery section already
carries the search-before-claiming policy, so the repeated "Before you answer
from memory" footer from the earlier draft is intentionally omitted.

## 3. Configuration-dependent text

`requireDiscovery: false` replaces the discovery requirement with:

```text
A direct call still requires a loaded definition; tool_dispatch may target a cataloged name without prior discovery. Do not search a name you invented just to confirm it exists.
```

With only `stable-proxy` enabled, it uses the dispatcher-only wording instead:

```text
tool_dispatch may target a cataloged name without prior discovery. Do not search a name you invented just to confirm it exists.
```

`mode: [stable-proxy]` also replaces the call-path paragraph with:

```text
Dispatch the exact match with tool_dispatch. Do not probe or substitute bash or another general tool.
```

`familyDiscovery: matched` does not change the system prompt; it changes which
siblings a search discovers.

## 4. Budgeted list

The configured character budget covers the header, the names, and any shortening
notice. The footer follows the budgeted list. When the full list does not fit,
the section keeps whole names and inserts:

```text
This list is shortened to save room: N deferred tools are not shown. This list does not show all that you can do.
```

If even the notice cannot fit, the section is `…`.

## Search result rendering

The model-facing search result is compact plain text. Parameter structure is
flattened into indented `path: type` rows, with constrained fields and nested
children shown without a JSON schema. Parameter descriptions are omitted by
default; `tool_schema: true` includes them and forces a full definition when the
same match would otherwise compress to a repeat. Family rows and their marker
legend are omitted by default; `family: true` includes them. The canonical value
still carries the JSON envelope for programs and resume.

## Appendix: current tool descriptions

### tool_search

```text
Load deferred tool definitions by exact name, or search by capability keywords when the name is unknown.
```

Parameters:

```text
query: A deferred tool's exact name when the list names it; otherwise task-oriented capability keywords from the request (any language). Include the object, action, or service involved. If nothing matches, retry once with a short English equivalent.
tool_schema: Include parameter descriptions and force a full definition even if the same definition is already in the conversation. Defaults to false.
family: Show family members for each match. Discovery still makes those siblings dispatchable when hidden. Defaults to false.
```

### tool_dispatch

```text
Execute one deferred tool after tool_search discovery exposed its name: an exact match, a family member, or a Skill binding. A schema-loaded tool may instead be called directly on the next step; this dispatcher remains available as the explicit fallback. The target name goes in the top-level "tool" field and the target's parameters go in "arguments", for example {"tool":"example_tool","arguments":{"key":"value"}}. Omit "arguments" when the target takes no parameters. A program receives { protocol, tool, value }; value is the target canonical value and does not repeat rendered content.
```
