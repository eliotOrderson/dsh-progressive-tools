import { applyPatch, parsePatch, reversePatch } from 'diff'
import { randomUUID } from 'node:crypto'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const STABLE_DIRECT_PATCH_PATH = fileURLToPath(
  new URL('../../patches/@deepseek-ai__dsh-tools.stable-direct.patch', import.meta.url),
)
const STABLE_DIRECT_PATCH_TARGETS = [
  { dshVersion: '0.3.0-rc.4', toolsVersion: '0.3.0-rc.4', patchPath: STABLE_DIRECT_PATCH_PATH },
  { dshVersion: '0.3.0-rc.5', toolsVersion: '0.3.0-rc.5', patchPath: STABLE_DIRECT_PATCH_PATH },
] as const
export const SUPPORTED_PATCH_VERSIONS = STABLE_DIRECT_PATCH_TARGETS.map(target => target.dshVersion)
const PATCH_FILES = 3

export interface HostPackage {
  readonly dshRoot: string | undefined
  readonly dshVersion: string | undefined
  readonly toolsRoot: string
  readonly toolsVersion: string
  readonly patchPath: string
}

export interface HostPatchOptions {
  readonly root?: string
  /** DSH's profile install anchor, a package manifest or DSH package directory. */
  readonly installAnchor?: string
  readonly force?: boolean
  readonly dryRun?: boolean
}

export type HostPatchResult =
  | { readonly host: HostPackage; readonly state: 'applicable' | 'applied'; readonly changed: false }
  | { readonly host: HostPackage; readonly state: 'applied'; readonly changed: true; readonly backupRoot: string }

interface PackageManifest {
  readonly name?: unknown
  readonly version?: unknown
}

function readPackage(directory: string): PackageManifest {
  const value: unknown = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
  if (typeof value !== 'object' || value === null) throw new Error(`${directory} has no package manifest`)
  return value as PackageManifest
}

function isPackageRoot(directory: string, name: string): boolean {
  if (!existsSync(join(directory, 'package.json'))) return false
  try {
    return readPackage(directory).name === name
  } catch {
    return false
  }
}

function isDshRoot(directory: string): boolean {
  return isPackageRoot(directory, '@deepseek-ai/dsh')
}

function walkToDshRoot(start: string): string | undefined {
  let directory = start
  while (true) {
    if (isDshRoot(directory)) return directory
    const parent = dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

function resolveDshHome(): string {
  const configured = process.env.DSH_HOME?.trim()
  return resolve(configured === undefined || configured === '' ? join(homedir(), '.dsh') : configured)
}

function normalizeDshRoot(value: string): string {
  const absolute = resolve(value)
  if (isDshRoot(absolute)) return absolute
  const parent = dirname(absolute)
  if (isDshRoot(parent)) return parent
  throw new Error(`${absolute} is not an installed @deepseek-ai/dsh package`)
}

function resolveToolsRoot(dshRoot: string): string {
  const require = createRequire(join(dshRoot, 'package.json'))
  try {
    return dirname(require.resolve('@deepseek-ai/dsh-tools/package.json'))
  } catch (error) {
    throw new Error(
      `Could not resolve @deepseek-ai/dsh-tools from ${dshRoot}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

interface HostLocation {
  readonly dshRoot: string | undefined
  readonly toolsRoot: string
}

function hostFromRoot(value: string): HostLocation {
  const dshRoot = normalizeDshRoot(value)
  return { dshRoot, toolsRoot: resolveToolsRoot(dshRoot) }
}

function tryHostFromRoot(value: string): HostLocation | undefined {
  try {
    return hostFromRoot(value)
  } catch {
    return undefined
  }
}

const pluginRequire = createRequire(import.meta.url)

function moduleDshRoot(): string | undefined {
  try {
    const manifest = pluginRequire.resolve('@deepseek-ai/dsh/package.json')
    const root = dirname(manifest)
    return isDshRoot(root) ? root : undefined
  } catch {
    return undefined
  }
}

function sharedHost(home: string): HostLocation | undefined {
  const shared = join(home, 'profiles', 'node_modules', '@deepseek-ai')
  const dshCandidate = join(shared, 'dsh')
  const toolsCandidate = join(shared, 'dsh-tools')

  let dshRoot: string | undefined
  if (isDshRoot(dshCandidate)) dshRoot = realpathSync(dshCandidate)

  let toolsRoot: string | undefined
  if (isPackageRoot(toolsCandidate, '@deepseek-ai/dsh-tools')) {
    toolsRoot = realpathSync(toolsCandidate)
  } else if (dshRoot !== undefined) {
    try {
      toolsRoot = resolveToolsRoot(dshRoot)
    } catch {
      toolsRoot = undefined
    }
  }

  if (dshRoot === undefined && toolsRoot !== undefined) {
    const found = walkToDshRoot(toolsRoot)
    if (found !== undefined) dshRoot = found
  }
  return toolsRoot === undefined ? undefined : { dshRoot, toolsRoot }
}

function detectHost(): HostLocation {
  const installDir = process.env.DSH_INSTALL_DIR?.trim()
  if (installDir !== undefined && installDir !== '') {
    const fromInstallDir = tryHostFromRoot(installDir)
    if (fromInstallDir !== undefined) return fromInstallDir
  }

  const resolvedRoot = moduleDshRoot()
  if (resolvedRoot !== undefined) {
    const fromModule = tryHostFromRoot(resolvedRoot)
    if (fromModule !== undefined) return fromModule
  }

  const home = resolveDshHome()
  const fromShared = sharedHost(home)
  if (fromShared !== undefined) return fromShared

  throw new Error(
    'Could not locate @deepseek-ai/dsh-tools from the running plugin.\n'
    + `Tried DSH_INSTALL_DIR=${installDir === undefined || installDir === '' ? '(not set)' : JSON.stringify(installDir)}, `
    + 'module resolution of @deepseek-ai/dsh, and '
    + `${join(home, 'profiles', 'node_modules', '@deepseek-ai')}.\n`
    + 'Set DSH_ROOT to the @deepseek-ai/dsh package directory, or load the plugin through a DSH profile.',
  )
}

function configuredRoot(): string | undefined {
  const value = process.env.DSH_ROOT?.trim()
  return value === undefined || value === '' ? undefined : value
}

function resolveHost(requested: string | undefined, installAnchor: string | undefined): HostLocation {
  const root = requested ?? configuredRoot()
  if (root !== undefined) return hostFromRoot(root)
  if (installAnchor !== undefined) return hostFromRoot(installAnchor)
  return detectHost()
}

export function locateHost(
  options: Pick<HostPatchOptions, 'root' | 'installAnchor' | 'force'> = {},
): HostPackage {
  const found = resolveHost(options.root, options.installAnchor)
  const dsh = found.dshRoot === undefined ? undefined : readPackage(found.dshRoot)
  const tools = readPackage(found.toolsRoot)
  const dshVersion = typeof dsh?.version === 'string' ? dsh.version : undefined
  const toolsVersion = typeof tools.version === 'string' ? tools.version : undefined
  if (toolsVersion === undefined) throw new Error(`${found.toolsRoot} has no package version`)

  const matched = STABLE_DIRECT_PATCH_TARGETS.find(target =>
    target.toolsVersion === toolsVersion
    && target.dshVersion === dshVersion,
  )
  if (matched === undefined && options.force !== true) {
    const supported = STABLE_DIRECT_PATCH_TARGETS
      .map(target => `- DSH ${target.dshVersion} with @deepseek-ai/dsh-tools ${target.toolsVersion}`)
      .join('\n')
    throw new Error(
      `No bundled host patch targets DSH ${dshVersion ?? '(unknown)'} with @deepseek-ai/dsh-tools ${toolsVersion}.\n`
      + `Supported pairs:\n${supported}\n`
      + 'Use the host patch helper with --force to apply the latest bundled patch anyway',
    )
  }
  const patchPath = matched?.patchPath
    ?? STABLE_DIRECT_PATCH_TARGETS[STABLE_DIRECT_PATCH_TARGETS.length - 1]?.patchPath
  if (patchPath === undefined) throw new Error('No bundled host patches are configured')
  return { dshRoot: found.dshRoot, dshVersion, toolsRoot: found.toolsRoot, toolsVersion, patchPath }
}

function parseHostPatch(patchPath: string): ReturnType<typeof parsePatch> {
  if (!existsSync(patchPath)) throw new Error(`Patch file is missing: ${patchPath}`)
  const files = parsePatch(readFileSync(patchPath, 'utf8'))
  if (files.length !== PATCH_FILES) {
    throw new Error(`Expected ${PATCH_FILES} file entries in the host patch, found ${files.length}`)
  }
  for (const file of files) {
    if (file.oldFileName === undefined || file.newFileName === undefined) {
      throw new Error('Patch entry is missing a file name')
    }
    if (file.oldFileName === '/dev/null' || file.newFileName === '/dev/null') {
      throw new Error(`Unsupported file creation or deletion in the host patch: ${file.newFileName}`)
    }
    const oldName = file.oldFileName.replace(/^[ab]\//, '')
    const newName = file.newFileName.replace(/^[ab]\//, '')
    if (oldName !== newName) {
      throw new Error(`Unsupported rename in the host patch: ${file.oldFileName} -> ${file.newFileName}`)
    }
  }
  return files
}

function targetPath(
  toolsRoot: string,
  file: { oldFileName?: string | undefined; newFileName?: string | undefined },
): string {
  const name = file.newFileName ?? file.oldFileName
  if (name === undefined) throw new Error('Patch target is missing a file name')
  const relativeName = name.replace(/^[ab]\//, '')
  if (isAbsolute(relativeName)) throw new Error(`Patch target must be relative: ${name}`)
  const target = resolve(toolsRoot, relativeName)
  const root = toolsRoot.endsWith(sep) ? toolsRoot : `${toolsRoot}${sep}`
  if (target !== toolsRoot && !target.startsWith(root)) {
    throw new Error(`Patch target escapes the tools package: ${name}`)
  }
  return target
}

function assertRealTarget(toolsRoot: string, target: string): void {
  if (lstatSync(target).isSymbolicLink()) {
    throw new Error(`Patch target is a symbolic link: ${target}`)
  }
  const root = realpathSync(toolsRoot)
  const resolved = realpathSync(target)
  const relation = relative(root, resolved)
  if (relation === '' || relation === '..' || relation.startsWith(`..${sep}`) || isAbsolute(relation)) {
    throw new Error(`Patch target resolves outside the tools package: ${target}`)
  }
}

function applyDirection(
  files: ReturnType<typeof parsePatch>,
  toolsRoot: string,
  reverse: boolean,
): { ok: true; outputs: { target: string; content: string }[] } | { ok: false; target?: string } {
  const outputs: { target: string; content: string }[] = []
  for (const file of files) {
    const target = targetPath(toolsRoot, file)
    if (!existsSync(target)) throw new Error(`Patch target is missing: ${target}`)
    assertRealTarget(toolsRoot, target)
    const source = readFileSync(target, 'utf8')
    const next = applyPatch(source, reverse ? reversePatch(file) : file, { fuzzFactor: 0 })
    if (typeof next !== 'string') return { ok: false, target }
    outputs.push({ target, content: next })
  }
  return { ok: true, outputs }
}

function patchState(files: ReturnType<typeof parsePatch>, toolsRoot: string): 'applicable' | 'applied' {
  const forward = applyDirection(files, toolsRoot, false)
  if (forward.ok) return 'applicable'
  const reverse = applyDirection(files, toolsRoot, true)
  if (reverse.ok) return 'applied'
  throw new Error(
    `The host patch does not apply cleanly to ${toolsRoot}.`
    + `\nCould not apply to: ${forward.target ?? 'unknown file'}`
    + `\nCould not reverse from: ${reverse.target ?? 'unknown file'}`
    + `\nIf the package was partially patched, copy the original files back from its .stable-direct-backup-* directory.`,
  )
}

function writeOutputs(outputs: readonly { target: string; content: string }[]): void {
  const staged: { target: string; temporary: string }[] = []
  try {
    for (const output of outputs) {
      const temporary = join(dirname(output.target), `.${basename(output.target)}.${randomUUID()}.tmp`)
      staged.push({ target: output.target, temporary })
      writeFileSync(temporary, output.content, 'utf8')
    }
    for (const { target, temporary } of staged) renameSync(temporary, target)
  } finally {
    for (const { temporary } of staged) rmSync(temporary, { force: true })
  }
}

function backupTargets(files: ReturnType<typeof parsePatch>, toolsRoot: string): string {
  const backupRoot = mkdtempSync(join(toolsRoot, '.stable-direct-backup-'))
  for (const file of files) {
    const target = targetPath(toolsRoot, file)
    assertRealTarget(toolsRoot, target)
    const relativeName = target.slice(toolsRoot.length).replace(/^[/\\]+/, '')
    const destination = join(backupRoot, relativeName)
    mkdirSync(dirname(destination), { recursive: true })
    cpSync(target, destination)
  }
  return backupRoot
}

function restoreTargets(
  files: ReturnType<typeof parsePatch>,
  toolsRoot: string,
  backupRoot: string,
): void {
  for (const file of files) {
    const target = targetPath(toolsRoot, file)
    assertRealTarget(toolsRoot, target)
    const relativeName = target.slice(toolsRoot.length).replace(/^[/\\]+/, '')
    cpSync(join(backupRoot, relativeName), target)
  }
}

export function applyHostPatch(options: HostPatchOptions = {}): HostPatchResult {
  const host = locateHost(options)
  const files = parseHostPatch(host.patchPath)
  const state = patchState(files, host.toolsRoot)
  if (state === 'applied' || options.dryRun) {
    return { host, state, changed: false }
  }

  const applied = applyDirection(files, host.toolsRoot, false)
  if (!applied.ok) throw new Error(`The host patch failed to apply to: ${applied.target}`)
  const backupRoot = backupTargets(files, host.toolsRoot)

  try {
    writeOutputs(applied.outputs)
    if (patchState(files, host.toolsRoot) !== 'applied') {
      throw new Error('The host patch did not verify after applying')
    }
  } catch (error) {
    const patchError = error instanceof Error ? error.message : String(error)
    try {
      restoreTargets(files, host.toolsRoot, backupRoot)
    } catch (restoreError) {
      throw new Error(
        `The host patch failed and restoring the original files also failed. Backup: ${backupRoot}.\n`
        + `Patch error: ${patchError}\n`
        + `Restore error: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`,
      )
    }
    throw new Error(
      `The host patch failed; restored the original files. Backup: ${backupRoot}.\n${patchError}`,
    )
  }
  return { host, state: 'applied', changed: true, backupRoot }
}
