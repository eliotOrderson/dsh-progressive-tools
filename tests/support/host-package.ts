import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPatch, parsePatch, reversePatch } from 'diff'

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const patchPath = join(root, 'patches', '@deepseek-ai__dsh-tools.stable-direct.patch')
const sourceTools = join(root, 'node_modules', '@deepseek-ai', 'dsh-tools')
const DEFAULT_VERSION = '0.3.0-rc.5'

export interface TemporaryHost {
  readonly root: string
  readonly tools: string
}

function read(path: string): string {
  return readFileSync(path, 'utf8')
}

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function writeVersion(path: string, version: string): void {
  const manifest = JSON.parse(read(path)) as Record<string, unknown>
  manifest.version = version
  write(path, JSON.stringify(manifest, null, 2))
}

export function createTemporaryHost(version = DEFAULT_VERSION): TemporaryHost {
  const host = mkdtempSync(join(tmpdir(), 'dsh-progressive-host-'))
  const tools = join(host, 'node_modules', '@deepseek-ai', 'dsh-tools')
  cpSync(sourceTools, tools, { recursive: true, dereference: true })
  if (read(join(tools, 'lib', 'index.js')).includes('setInjected')) {
    for (const file of parsePatch(read(patchPath))) {
      const name = file.newFileName ?? file.oldFileName
      if (name === undefined) throw new Error('fixture patch has an unnamed file')
      const target = join(tools, name.replace(/^[ab]\//, ''))
      const next = applyPatch(read(target), reversePatch(file), { fuzzFactor: 0 })
      if (next === false) throw new Error(`could not reverse fixture patch: ${name}`)
      writeFileSync(target, next)
    }
  }
  writeVersion(join(tools, 'package.json'), version)
  write(join(host, 'package.json'), JSON.stringify({
    name: '@deepseek-ai/dsh',
    version,
  }))
  return { root: host, tools }
}
