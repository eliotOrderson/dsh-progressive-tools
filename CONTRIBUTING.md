# Contributing

Contributions are welcome through focused issues and pull requests. Coding
agents must also follow [AGENTS.md](./AGENTS.md).

## Development setup

- Node.js `^24.22.3` or `>=26.13.1`, pnpm 11.

```sh
pnpm install
pnpm run check          # typecheck, lint, tests, build, client check, publint
pnpm peers check
```

`client.js` is bundled from the ES modules in `src/ui/` by
`scripts/build-client.mjs` (esbuild, CommonJS factory, React kept external).
Edit those modules and run `pnpm run build:client`; `pnpm run check` runs
`check:client`, which fails when the committed artifact is stale. Surface
selection and tool classification live in `src/shared/`. The host uses both; the
page imports the shared surface rules and renders the host's group metadata.
Change those rules there rather than adding a second copy to the page.

Run `pnpm run check` before finishing. For changes that can affect the request
prefix, also measure a real session with `pnpm run cache-report <session-id>`
and compare steps with and without a `request/header` change.

## Change guidelines

- Reproduce the problem at the public runtime boundary, then make the smallest
  complete change. Do not change dependencies, public modes, or session
  protocols merely to make a fixture pass.
- Keep runtime behavior on public DSH services and events, per-agent state
  isolated, and every effect reversible.
- Keep the tool-surface restriction and execution routing aligned. Any newly
  deferred path must be covered by the monotonic routing guard and an
  end-to-end request test.
- Add tests for behavior changes, including resume and unload paths. An
  explanation is not evidence; keep a failing request, assertion, or
  reproducible scenario a maintainer can inspect.
- When public behavior changes, update `README.md`, `README.zh-CN.md`,
  `docs/requirements.md`, `docs/configuration.md`, `docs/architecture.md`, and
  `CHANGELOG.md` in the same change. Keep both README languages in sync.
- Comments and docs explain intent and constraints, not restatements of code.
- Do not add runtime dependencies without discussion; the plugin depends only on
  the DSH peer packages, the schemastery validator, and the small pure-Node
  `diff` package used by the bundled host-patch helper.
- Use Conventional Commit subjects and keep commits focused. Do not add
  attribution footers.

## Pull requests

Describe the user-visible problem, the chosen behavior, compatibility impact,
and verification performed. Include resume/unload evidence for lifecycle
changes and actual request assertions for presentation changes. State when a
test uses a fixture instead of a real interpreter. See
[testing](./docs/testing.md) for suite boundaries and evidence limits.

## Release procedure

1. Choose a version that reflects compatibility impact. A host-baseline change
   warrants a minor bump while the plugin is `0.x`.
2. Update `package.json`, both READMEs and their install commands, the
   changelog, and compatibility notes.
3. Run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm run check`, and
   `pnpm peers check`. Review the package contents and documentation links.
4. Commit the release, push to `main`, and wait for CI on that exact commit.
   Create a `vX.Y.Z` tag there and never move a published tag.
5. Pack from that checkout with `pnpm pack --pack-destination <dir>`, inspect
   the tarball (compiled entries, declarations, `cordis.patch.yml`, license,
   docs), and record a SHA-256 checksum. Create a GitHub Release targeting the
   verified tag with the archive, checksum, required host version, behavior
   changes, upgrade steps, and known limits. Attach the archive under the stable
   asset name `dsh-progressive-tools.tgz` too: both READMEs link
   `releases/latest/download/dsh-progressive-tools.tgz`.
6. Publish to npm only as a separate, verified step; a GitHub release does not
   imply registry availability.

Do not silently replace a released tag or archive. Publish a corrective version
and explain the affected behavior; point users to a known-working host/plugin
pair if a release is unusable. Session backups and host storage migration
follow the [migration guide](./docs/migration.md).
