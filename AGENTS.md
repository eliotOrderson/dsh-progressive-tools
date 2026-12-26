# Agent instructions

- Before changing behavior, read [CONTRIBUTING.md](./CONTRIBUTING.md) and the
  [requirements](./docs/requirements.md).
- Before changing tool admission, prompt projection, or routing, read the
  relevant [architecture](./docs/architecture.md) section.
- Before relying on a fixture, coverage claim, or evidence limit, read
  [docs/testing.md](./docs/testing.md).

Do not weaken `tests/agent-loop.spec.ts` or the routing-guard tests to make a
change pass: they are the prefix and bypass gates.

## Content policy

- Never mention AI assistant identities, model names, or AI vendors other than
  the host product this plugin extends, in code, comments, documentation,
  commit messages, or any other project text. Describe capabilities and
  protocols generically (for example "provider-native deferred tool protocol").
- Do not add attribution footers or co-author trailers to commits.
