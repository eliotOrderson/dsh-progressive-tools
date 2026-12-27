#!/usr/bin/env node

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sourcePath = fileURLToPath(new URL('../src/runtime/host-patch.ts', import.meta.url))
const builtPath = fileURLToPath(new URL('../lib/runtime/host-patch.js', import.meta.url))
const helper = await import(
  new URL(existsSync(sourcePath) ? '../src/runtime/host-patch.ts' : '../lib/runtime/host-patch.js', import.meta.url).href
)
const { applyHostPatch, SUPPORTED_PATCH_VERSIONS } = helper

function help() {
  console.log(`Usage: pnpm run patch:host -- [options]

Apply the stable-direct host patch to an installed DSH package.

The host is found through --root, DSH_ROOT, DSH_INSTALL_DIR, module resolution
of @deepseek-ai/dsh, then the legacy $DSH_HOME (default ~/.dsh)
profiles/node_modules shared layer. The bundled patch targets DSH
${SUPPORTED_PATCH_VERSIONS.join(', ')}. No external patch command is required.

Options:
  --root <path>   DSH package directory. Defaults to DSH_ROOT, DSH_INSTALL_DIR,
                  then automatic discovery.
  --dry-run       Check whether the patch can be applied without writing files.
  --force         Apply despite a DSH or @deepseek-ai/dsh-tools version mismatch.
  --help          Show this help.`)
}

function parseArguments(argv) {
  const options = { root: undefined, dryRun: false, force: false, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--') continue
    else if (argument === '--help' || argument === '-h') options.help = true
    else if (argument === '--dry-run') options.dryRun = true
    else if (argument === '--force') options.force = true
    else if (argument === '--root') {
      const value = argv[index + 1]
      if (value === undefined) throw new Error('--root requires a path')
      options.root = value
      index += 1
    } else if (argument.startsWith('--root=')) {
      options.root = argument.slice('--root='.length)
      if (options.root === '') throw new Error('--root requires a path')
    } else {
      throw new Error(`Unknown argument: ${argument}`)
    }
  }
  return options
}

function report(result) {
  const { host } = result
  console.log(host.dshRoot === undefined
    ? 'DSH: not resolved; using the shared dsh-tools link'
    : `DSH: ${host.dshRoot} (${host.dshVersion})`)
  console.log(`Tools: ${host.toolsRoot} (${host.toolsVersion})`)
  console.log(`Patch: ${host.patchPath}`)

  if (result.changed) {
    if (result.migratedFrom !== undefined) console.log(`Migrated legacy patch: ${result.migratedFrom}`)
    console.log(`Backup: ${result.backupRoot}`)
    console.log('Host patch applied and verified. Restart DSH before enabling direct calls.')
  } else if (result.state === 'applied') {
    console.log('Host patch is already applied. Restart DSH before enabling direct calls.')
  } else if (result.legacyPatchPath !== undefined) {
    console.log(`Legacy host patch detected: ${result.legacyPatchPath}`)
    console.log('Host patch can be migrated and applied cleanly (dry run).')
  } else {
    console.log('Host patch can be applied cleanly (dry run).')
  }
}

function main() {
  const options = parseArguments(process.argv.slice(2))
  if (options.help) {
    help()
    return
  }
  report(applyHostPatch({
    ...options.root === undefined ? {} : { root: options.root },
    force: options.force,
    dryRun: options.dryRun,
  }))
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
