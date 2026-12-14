#!/usr/bin/env node
/**
 * Bundle the shipped root client.js from the `src/ui/` ES modules with esbuild.
 *
 * The bundle stays a CommonJS factory inside the host's
 * `window.__ModuleLoader__.load({ factory(require) { ... } })` wrapper, so the
 * browser still gets React through the loader's `require` seed. The output is
 * minified and tree-shaken; the source modules remain the reviewable artifact.
 * `--check` verifies the committed bundle is not stale instead of writing it.
 */

import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const entry = join(root, 'src', 'ui', 'entry.js')
const PACKAGE = '@mr.robot/dsh-progressive-tools'

function indent(text, spaces) {
  const pad = ' '.repeat(spaces)
  return text.split('\n').map(line => (line === '' ? '' : pad + line)).join('\n')
}

async function generate() {
  const result = await build({
    entryPoints: [entry],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    target: ['es2022'],
    external: ['react'],
    minify: true,
    treeShaking: true,
    charset: 'utf8',
    legalComments: 'none',
    logLevel: 'silent',
    loader: { '.css': 'text' },
  })
  const bundled = result.outputFiles?.[0]?.text
  if (bundled === undefined) throw new Error('esbuild produced no client output')
  const body = indent(bundled.trimEnd(), 4)
  return `window.__ModuleLoader__.load({\n  id: '${PACKAGE}',\n  factory(require) {\n    const module = { exports: {} }\n    const exports = module.exports\n${body}\n    return module.exports.default ?? module.exports\n  },\n})\n`
}

const target = join(root, 'client.js')
const generated = await generate()

if (process.argv.includes('--check')) {
  const existing = readFileSync(target, 'utf8')
  if (existing !== generated) {
    console.error('client.js is stale: run `pnpm run build:client` and commit the artifact')
    process.exitCode = 1
  }
} else {
  writeFileSync(target, generated)
}
