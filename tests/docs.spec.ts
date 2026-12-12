import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const SKIP = new Set(['node_modules', 'lib', 'coverage', '.git', '.worktrees'])
const LINK = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?\s*\)/g
const REGRESSION_ROW = /`([a-z0-9-]+\.spec\.ts)` › ([^|\n]+)/g

function markdownFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...markdownFiles(path))
    else if (entry.name.endsWith('.md')) files.push(path)
  }
  return files
}

describe('documentation references', () => {
  it('resolves every relative markdown link', () => {
    const broken: string[] = []
    for (const file of markdownFiles(root)) {
      for (const match of readFileSync(file, 'utf8').matchAll(LINK)) {
        const target = match[1]
        if (target === undefined) continue
        if (target.startsWith('#') || target.startsWith('http') || target.startsWith('mailto:')) continue
        const [path] = target.split('#')
        if (path === undefined || path === '') continue
        if (!existsSync(resolve(dirname(file), path))) broken.push(`${file.slice(root.length + 1)} -> ${target}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('names live tests in the regression table', () => {
    const doc = readFileSync(join(root, 'docs/testing.md'), 'utf8')
    const expected: { file: string; name: string }[] = []
    for (const match of doc.matchAll(REGRESSION_ROW)) {
      const file = match[1]
      const name = match[2]?.trim()
      if (file === undefined || name === undefined || name === '') continue
      expected.push({ file, name })
    }
    expect(expected.length).toBeGreaterThan(0)
    const stale = expected
      .filter(({ file, name }) => !readFileSync(join(root, 'tests', file), 'utf8').includes(name))
      .map(({ file, name }) => `${file}: ${name}`)
    expect(stale).toEqual([])
  })

  it('keeps the changelog version aligned with package.json', () => {
    const manifest: unknown = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    if (typeof manifest !== 'object' || manifest === null || typeof Reflect.get(manifest, 'version') !== 'string') {
      throw new Error('package.json has no version string')
    }
    const version = Reflect.get(manifest, 'version') as string
    const latest = /^## \[(\d+\.\d+\.\d+)\]/m.exec(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'))
    expect(latest?.[1]).toBe(version)
  })
})
