# Agent instructions

Change, test, documentation, and release rules live in
[CONTRIBUTING.md](./CONTRIBUTING.md); read them before changing behavior. Design
constraints and invariants are in
[docs/requirements.md](./docs/requirements.md) and
[docs/architecture.md](./docs/architecture.md), and suite boundaries plus
evidence limits are in [docs/testing.md](./docs/testing.md).

Do not weaken `tests/agent-loop.spec.ts` or the routing-guard tests to make a
change pass: they are the prefix and bypass gates.

## Content policy

- Never mention AI assistant identities, model names, or AI vendors other than
  the host product this plugin extends, in code, comments, documentation,
  commit messages, or any other project text. Describe capabilities and
  protocols generically (for example "provider-native deferred tool protocol").
- Do not add attribution footers or co-author trailers to commits.
