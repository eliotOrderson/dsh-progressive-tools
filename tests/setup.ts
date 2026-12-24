import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

const home = mkdtempSync(join(tmpdir(), 'dsh-progressive-test-home-'))
const previous = {
  home: process.env.DSH_HOME,
  root: process.env.DSH_ROOT,
  install: process.env.DSH_INSTALL_DIR,
}

process.env.DSH_HOME = home
// Keep host discovery from falling back to module resolution and patching an
// installed DSH when the development patch is missing.
process.env.DSH_ROOT = home
delete process.env.DSH_INSTALL_DIR

function restore(name: 'DSH_HOME' | 'DSH_ROOT' | 'DSH_INSTALL_DIR', value: string | undefined): void {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

afterAll(() => {
  restore('DSH_HOME', previous.home)
  restore('DSH_ROOT', previous.root)
  restore('DSH_INSTALL_DIR', previous.install)
  rmSync(home, { recursive: true, force: true })
})
