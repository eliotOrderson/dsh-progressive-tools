#!/usr/bin/env node
/**
 * Generate the shipped root client.js from the src/ui fragments.
 *
 * Fragments are plain script bodies without imports, concatenated in the fixed
 * order below inside the host module factory. Indentation is fixed at four
 * spaces so the output is reproducible. `--check` verifies the artifact is not
 * stale instead of writing it.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

const PACKAGE = '@mr.robot/dsh-progressive-tools'

// Fixed order: each fragment may use names declared by an earlier one.
const FRAGMENTS = [
  'bootstrap.js',
  'i18n.js',
  'styles.js',
  'helpers.js',
  'classify.js',
  'components.js',
  'page-hooks.js',
  'page.js',
  'register.js',
]

function indent(text, spaces) {
  const pad = ' '.repeat(spaces)
  return text.split('\n').map(line => (line === '' ? '' : pad + line)).join('\n')
}

function generate() {
  const body = FRAGMENTS
    .map(name => indent(readFileSync(join(root, 'src', 'ui', name), 'utf8').replace(/\n$/, ''), 4))
    .join('\n\n')
  return `window.__ModuleLoader__.load({\n  id: '${PACKAGE}',\n  factory(require) {\n${body}\n  },\n})\n`
}

const target = join(root, 'client.js')
const generated = generate()

if (process.argv.includes('--check')) {
  const existing = readFileSync(target, 'utf8')
  if (existing !== generated) {
    console.error('client.js is stale: run `pnpm run build:client` and commit the artifact')
    process.exitCode = 1
  }
} else {
  writeFileSync(target, generated)
}
