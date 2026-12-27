import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPatch, parsePatch } from 'diff'
import { describe, expect, it } from 'vitest'
import { locateHost, SUPPORTED_PATCH_VERSIONS } from '../src/runtime/host-patch.js'
import { createTemporaryHost } from './support/host-package.js'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const scriptPath = join(root, 'scripts', 'apply-host-patch.mjs')
const emptyPath = mkdtempSync(join(tmpdir(), 'dsh-progressive-empty-path-'))

function read(path: string): string {
  return readFileSync(path, 'utf8')
}

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function run(args: string[], env: NodeJS.ProcessEnv = {}): string {
  const base = { ...process.env }
  delete base.DSH_ROOT
  delete base.DSH_INSTALL_DIR
  return execFileSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    env: { ...base, PATH: emptyPath, ...env },
  })
}


function applyFixturePatch(host: ReturnType<typeof createTemporaryHost>, fixture: string): void {
  const patch = parsePatch(read(join(root, 'patches', 'legacy', fixture)))
  for (const file of patch) {
    const name = file.newFileName ?? file.oldFileName
    if (name === undefined) throw new Error('fixture patch has an unnamed file')
    const target = join(host.tools, name.replace(/^[ab]\//, ''))
    const next = applyPatch(read(target), file, { fuzzFactor: 0 })
    if (next === false) throw new Error(`could not apply fixture patch: ${name}`)
    writeFileSync(target, next)
  }
}

describe('host patch helper', () => {
  it('applies and verifies a patch without an external patch command', () => {
    const host = createTemporaryHost()
    try {
      expect(read(join(host.tools, 'lib', 'index.js'))).not.toContain('setInjected')

      const dryRun = run(['--', '--root', host.root, '--dry-run'])
      expect(dryRun).toContain('Host patch can be applied cleanly (dry run).')
      expect(read(join(host.tools, 'lib', 'index.js'))).not.toContain('setInjected')

      const applied = run(['--root', host.root])
      expect(applied).toContain('Host patch applied and verified.')
      expect(read(join(host.tools, 'lib', 'index.js'))).toContain('setInjected')
      expect(read(join(host.tools, 'lib', 'types', 'index.d.ts'))).toContain('setInjected')
      expect(read(join(host.tools, 'src', 'index.ts'))).toContain('setInjected')
      expect(read(join(host.tools, 'lib', 'index.js'))).toContain('stableDirectVersion = 3')
      expect(read(join(host.tools, 'lib', 'types', 'index.d.ts'))).toContain('readonly stableDirectVersion: 3')
      expect(read(join(host.tools, 'src', 'index.ts'))).toContain('readonly stableDirectVersion = 3')
      expect(read(join(host.tools, 'lib', 'index.js'))).toContain('dispose.resolved')
      expect(read(join(host.tools, 'lib', 'types', 'index.d.ts'))).toContain('readonly resolved')
      expect(read(join(host.tools, 'src', 'index.ts'))).toContain('resolved: [...entries.keys()]')
      expect(readdirSync(host.tools).some(name => name.startsWith('.stable-direct-backup-'))).toBe(true)

      const again = run(['--root', host.root])
      expect(again).toContain('Host patch is already applied.')
      expect(existsSync(join(host.tools, 'lib', 'index.js'))).toBe(true)
    } finally {
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it.each(['stable-direct-v1.patch', 'stable-direct-v2.patch'])(
    'migrates the %s legacy patch to the current contract',
    fixture => {
      const host = createTemporaryHost()
      try {
        const files = ['lib/index.js', 'lib/types/index.d.ts', 'src/index.ts']
        const originals = new Map(files.map(name => [name, read(join(host.tools, name))] as const))
        applyFixturePatch(host, fixture)
        expect(read(join(host.tools, 'lib', 'index.js'))).toContain('setInjected')
        expect(read(join(host.tools, 'lib', 'index.js'))).not.toContain('stableDirectVersion = 3')

        const dryRun = run(['--root', host.root, '--dry-run'])
        expect(dryRun).toContain(`Legacy host patch detected: ${join(root, 'patches', 'legacy', fixture)}`)
        expect(dryRun).toContain('Host patch can be migrated and applied cleanly (dry run).')
        expect(read(join(host.tools, 'lib', 'index.js'))).not.toContain('stableDirectVersion = 3')

        const before = new Set(readdirSync(host.tools))
        const migrated = run(['--root', host.root])
        expect(migrated).toContain('Migrated legacy patch:')
        expect(migrated).toContain('Host patch applied and verified.')
        expect(read(join(host.tools, 'lib', 'index.js'))).toContain('stableDirectVersion = 3')
        expect(read(join(host.tools, 'lib', 'index.js'))).toContain('dispose.resolved')
        expect(read(join(host.tools, 'lib', 'types', 'index.d.ts'))).toContain('readonly stableDirectVersion: 3')
        expect(read(join(host.tools, 'src', 'index.ts'))).toContain('readonly stableDirectVersion = 3')

        const backups = readdirSync(host.tools)
          .filter(name => name.startsWith('.stable-direct-backup-') && !before.has(name))
        expect(backups).toHaveLength(1)
        const backup = backups[0]
        if (backup === undefined) throw new Error('migration backup directory missing')
        for (const [name, original] of originals) {
          expect(read(join(host.tools, backup, name))).toBe(original)
        }
        expect(run(['--root', host.root])).toContain('Host patch is already applied.')
      } finally {
        rmSync(host.root, { recursive: true, force: true })
      }
    },
  )

  it('refuses a host that matches no bundled legacy patch', () => {
    const host = createTemporaryHost()
    try {
      applyFixturePatch(host, 'stable-direct-v1.patch')
      const target = join(host.tools, 'lib', 'index.js')
      writeFileSync(target, read(target).replace('setInjected', 'setInjectedBroken'))
      expect(() => run(['--root', host.root])).toThrow(/No bundled legacy host patch could be reversed/)
      expect(() => run(['--root', host.root])).toThrow(/copy the original files back/)
      expect(read(join(host.tools, 'lib', 'index.js'))).not.toContain('stableDirectVersion = 3')
    } finally {
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('replaces patched files without mutating shared hard links', () => {
    const host = createTemporaryHost()
    const store = mkdtempSync(join(tmpdir(), 'dsh-progressive-store-'))
    try {
      const target = join(host.tools, 'lib', 'index.js')
      const stored = join(store, 'index.js')
      linkSync(target, stored)

      run(['--root', host.root])

      expect(read(target)).toContain('setInjected')
      expect(read(stored)).not.toContain('setInjected')
      expect(readdirSync(join(host.tools, 'lib')).some(name => name.endsWith('.tmp'))).toBe(false)
    } finally {
      rmSync(store, { recursive: true, force: true })
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it.skipIf(process.platform === 'win32')('refuses to patch through a symbolic-link target', () => {
    const host = createTemporaryHost()
    const outside = mkdtempSync(join(tmpdir(), 'dsh-progressive-outside-'))
    try {
      const target = join(host.tools, 'lib', 'index.js')
      const outsideFile = join(outside, 'index.js')
      cpSync(target, outsideFile)
      rmSync(target)
      symlinkSync(outsideFile, target)

      expect(() => run(['--root', host.root])).toThrow(/symbolic link/)
      expect(read(outsideFile)).not.toContain('setInjected')
    } finally {
      rmSync(outside, { recursive: true, force: true })
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it.skipIf(process.platform === 'win32')('refuses targets whose parent directory resolves outside the package', () => {
    const host = createTemporaryHost()
    const outside = mkdtempSync(join(tmpdir(), 'dsh-progressive-outside-'))
    try {
      const outsideLib = join(outside, 'lib')
      cpSync(join(host.tools, 'lib'), outsideLib, { recursive: true })
      rmSync(join(host.tools, 'lib'), { recursive: true, force: true })
      symlinkSync(outsideLib, join(host.tools, 'lib'), 'dir')

      expect(() => run(['--root', host.root])).toThrow(/resolves outside the tools package/)
      expect(read(join(outsideLib, 'index.js'))).not.toContain('setInjected')
    } finally {
      rmSync(outside, { recursive: true, force: true })
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('reports the backup directory when a partial patch cannot be completed', () => {
    const host = createTemporaryHost()
    try {
      run(['--root', host.root])
      const backup = readdirSync(host.tools).find(name => name.startsWith('.stable-direct-backup-'))
      if (backup === undefined) throw new Error('patch backup directory missing')
      cpSync(join(host.tools, backup, 'lib', 'index.js'), join(host.tools, 'lib', 'index.js'))

      expect(() => run(['--root', host.root])).toThrow(/stable-direct-backup-/)
    } finally {
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'keeps the backup path when restoring the original files fails',
    () => {
      const host = createTemporaryHost()
      const lib = join(host.tools, 'lib')
      try {
        chmodSync(lib, 0o500)
        expect(() => run(['--root', host.root]))
          .toThrow(/restoring the original files also failed[\s\S]*Backup: .*\.stable-direct-backup-/i)
        expect(readdirSync(host.tools).some(name => name.startsWith('.stable-direct-backup-'))).toBe(true)
      } finally {
        chmodSync(lib, 0o700)
        rmSync(host.root, { recursive: true, force: true })
      }
    },
  )

  it('finds the host through DSH_HOME profiles/node_modules', () => {
    const home = mkdtempSync(join(tmpdir(), 'dsh-progressive-home-'))
    const host = createTemporaryHost()
    try {
      const shared = join(home, 'profiles', 'node_modules', '@deepseek-ai')
      write(join(shared, 'dsh', 'package.json'), JSON.stringify({
        name: '@deepseek-ai/dsh',
        version: '0.3.0-rc.5',
      }))
      cpSync(host.tools, join(shared, 'dsh-tools'), { recursive: true, dereference: true })

      const dryRun = run(['--dry-run'], { DSH_HOME: home })
      expect(dryRun).toContain('Host patch can be applied cleanly (dry run).')

      const applied = run([], { DSH_HOME: home })
      expect(applied).toContain('Host patch applied and verified.')
      expect(read(join(shared, 'dsh-tools', 'lib', 'index.js'))).toContain('setInjected')
    } finally {
      rmSync(home, { recursive: true, force: true })
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('requires --force when the shared dsh-tools link has no DSH package version', () => {
    const home = mkdtempSync(join(tmpdir(), 'dsh-progressive-home-no-dsh-'))
    const host = createTemporaryHost()
    try {
      const shared = join(home, 'profiles', 'node_modules', '@deepseek-ai')
      cpSync(host.tools, join(shared, 'dsh-tools'), { recursive: true, dereference: true })

      expect(() => run(['--dry-run'], { DSH_HOME: home }))
        .toThrow(/No bundled host patch targets DSH \(unknown\) with @deepseek-ai\/dsh-tools/)
      expect(run(['--dry-run', '--force'], { DSH_HOME: home }))
        .toContain('Host patch can be applied cleanly (dry run).')
    } finally {
      rmSync(home, { recursive: true, force: true })
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it.each(['0.3.0-rc.4', '0.3.0-rc.5'])('finds the host from a DSH profile install anchor (%s)', version => {
    const host = createTemporaryHost(version)
    const previousRoot = process.env.DSH_ROOT
    const previousInstall = process.env.DSH_INSTALL_DIR
    delete process.env.DSH_ROOT
    delete process.env.DSH_INSTALL_DIR
    try {
      const located = locateHost({ installAnchor: join(host.root, 'package.json') })
      expect(located.dshRoot).toBe(host.root)
      expect(located.toolsRoot).toBe(host.tools)
      expect(located.dshVersion).toBe(version)
      expect(located.patchPath).toMatch(/stable-direct\.patch$/)
    } finally {
      if (previousRoot === undefined) delete process.env.DSH_ROOT
      else process.env.DSH_ROOT = previousRoot
      if (previousInstall === undefined) delete process.env.DSH_INSTALL_DIR
      else process.env.DSH_INSTALL_DIR = previousInstall
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('finds the host through DSH_INSTALL_DIR', () => {
    const host = createTemporaryHost()
    try {
      const dryRun = run(['--dry-run'], { DSH_INSTALL_DIR: host.root })
      expect(dryRun).toContain('Host patch can be applied cleanly (dry run).')
      expect(read(join(host.tools, 'lib', 'index.js'))).not.toContain('setInjected')
    } finally {
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('reports the supported version pairs for an unmatched host', () => {
    const host = createTemporaryHost('0.3.0-rc.6')
    try {
      expect(() => locateHost({ root: host.root }))
        .toThrow(/No bundled host patch targets DSH 0\.3\.0-rc\.6[\s\S]*0\.3\.0-rc\.4[\s\S]*0\.3\.0-rc\.5/)
    } finally {
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('uses the latest known patch with --force on an unmatched host', () => {
    const host = createTemporaryHost('0.3.0-rc.6')
    try {
      expect(locateHost({ root: host.root, force: true }).patchPath)
        .toMatch(/stable-direct\.patch$/)
    } finally {
      rmSync(host.root, { recursive: true, force: true })
    }
  })

  it('keeps package compatibility aligned with the bundled patch targets', () => {
    const manifest = JSON.parse(read(join(root, 'package.json'))) as {
      engines?: { dsh?: string }
      peerDependencies?: Record<string, string>
    }
    const range = SUPPORTED_PATCH_VERSIONS.join(' || ')
    expect(manifest.engines?.dsh).toBe(range)
    for (const [name, peerRange] of Object.entries(manifest.peerDependencies ?? {})) {
      if (name.startsWith('@deepseek-ai/dsh-')) expect(peerRange).toBe(range)
    }
  })
})

process.on('exit', () => {
  rmSync(emptyPath, { recursive: true, force: true })
})
