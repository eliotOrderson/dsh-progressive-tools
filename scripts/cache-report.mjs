#!/usr/bin/env node
/**
 * Report provider cache-hit behavior from durable session logs.
 *
 * DSH records each provider-reported usage on `assistant/message` events and
 * each changed request header on `request/header` events. This script folds
 * those records into a per-step cache report, so a real session shows whether
 * a tool-surface change invalidated the prefix cache.
 *
 * Usage:
 *   pnpm run cache-report                       # list recent sessions
 *   pnpm run cache-report <session-id|prefix>   # report one session
 *   pnpm run cache-report --all --limit 5
 *   pnpm run cache-report <id> --json
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const SESSION_FILE = 'session.v4.jsonl.zstd'
const LEGACY_FILE = 'session.v4.jsonl'

function parseArguments(argv) {
  const options = { all: false, json: false, limit: 10, maxSteps: 400, ids: [] }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--all') options.all = true
    else if (argument === '--json') options.json = true
    else if (argument === '--limit') options.limit = Number(argv[index += 1])
    else if (argument === '--max-steps') options.maxSteps = Number(argv[index += 1])
    else if (argument.startsWith('--')) throw new Error(`unknown option: ${argument}`)
    else options.ids.push(argument)
  }
  return options
}

function sessionRoot() {
  return process.env.DSH_HOME === undefined
    ? join(homedir(), '.dsh', 'sessions')
    : join(process.env.DSH_HOME, 'sessions')
}

/** Every stored session, newest first. */
function listSessions() {
  const root = sessionRoot()
  let workspaces
  try {
    workspaces = readdirSync(root)
  } catch {
    return []
  }
  const found = []
  for (const workspace of workspaces) {
    const workspaceDir = join(root, workspace)
    let entries
    try {
      entries = readdirSync(workspaceDir)
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.startsWith('session-')) continue
      const dir = join(workspaceDir, entry)
      const compressed = join(dir, SESSION_FILE)
      const legacy = join(dir, LEGACY_FILE)
      let path
      try {
        path = statSync(compressed).isFile() ? compressed : legacy
        if (!statSync(path).isFile()) continue
      } catch {
        continue
      }
      found.push({ id: entry, workspace, path, mtime: statSync(path).mtimeMs })
    }
  }
  return found.sort((left, right) => right.mtime - left.mtime)
}

const ZSTD_MAGIC = 0xFD2FB528

/**
 * Locate complete frames in the concatenated-frame container the JSONL session
 * backend writes. Mirrors `scanZstdFrames` in dsh-session-persistence-jsonl:
 * an interrupted append leaves at most a torn final frame, which is skipped.
 */
function scanFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`invalid frame magic at byte ${offset}`)
    offset += 4
    if (offset === buffer.length) return { frames, tornStart: start }
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 0x18) !== 0) throw new Error(`reserved frame-header bit at byte ${offset - 1}`)
    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (buffer.length - offset < remainingHeaderBytes) return { frames, tornStart: start }
    offset += remainingHeaderBytes
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const blockHeader = buffer.readUIntLE(offset, 3)
      offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 0x03
      const blockSize = blockHeader >>> 3
      if (blockType === 0x03) throw new Error(`reserved block type at byte ${offset - 3}`)
      const payloadBytes = blockType === 0x01 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) return { frames, tornStart: start }
      offset += payloadBytes
      if (lastBlock) break
    }
    if (checksum) {
      if (buffer.length - offset < 4) return { frames, tornStart: start }
      offset += 4
    }
    frames.push({ start, end: offset })
  }
  return { frames }
}

function decompressLog(bytes) {
  const { frames } = scanFrames(bytes)
  const chunks = []
  for (const frame of frames) {
    chunks.push(zstdDecompressSync(bytes.subarray(frame.start, frame.end)).toString('utf8'))
  }
  return chunks.join('')
}

function readEvents(session) {
  const bytes = readFileSync(session.path)
  const text = session.path.endsWith('.zstd') ? decompressLog(bytes) : bytes.toString('utf8')
  const events = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try {
      events.push(JSON.parse(line))
    } catch {
      // A torn tail line is possible while a session is still being written.
    }
  }
  return events
}

function promptTokens(usage) {
  return (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
}

function percent(cached, prompt) {
  if (prompt === 0) return null
  return Math.round((cached / prompt) * 1000) / 10
}

function formatNumber(value) {
  return value.toLocaleString('en-US')
}

function formatPercent(value) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

/**
 * Fold one session into per-step rows plus the request-header transitions
 * that can invalidate the provider prefix cache.
 */
function analyze(events) {
  const steps = []
  const headers = []
  let header
  for (const event of events) {
    if (event.type === 'request/header') {
      const tools = Array.isArray(event.data?.header?.tools) ? event.data.header.tools : []
      const previous = header
      header = {
        seq: event.seq,
        reason: event.data?.reason ?? 'unknown',
        names: tools.map(tool => tool.name),
        signature: JSON.stringify(tools.map(tool => tool.name)),
      }
      headers.push({ ...header, added: previous === undefined
        ? []
        : header.names.filter(name => !previous.names.includes(name)),
      removed: previous === undefined ? [] : previous.names.filter(name => !header.names.includes(name)) })
    }
    if (event.type !== 'assistant/message') continue
    const usage = event.data?.usage
    if (usage === undefined) continue
    steps.push({
      turn: event.data.turn,
      step: event.data.step,
      seq: event.seq,
      inputTokens: usage.inputTokens ?? 0,
      cacheReadTokens: usage.cacheReadTokens ?? 0,
      cacheWriteTokens: usage.cacheWriteTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
    })
  }
  // A step is a header transition when a new request/header was recorded after
  // the previous step; that is the only durable signal that the prefix changed.
  let lastSeq = -1
  for (const step of steps) {
    const transition = headers.find(header => header.seq > lastSeq && header.seq < step.seq)
    step.transition = transition
    lastSeq = step.seq
  }
  const totalPrompt = steps.reduce((sum, step) => sum + promptTokens(step), 0)
  const totalCached = steps.reduce((sum, step) => sum + step.cacheReadTokens, 0)
  return { steps, headers, totalPrompt, totalCached, hit: percent(totalCached, totalPrompt) }
}

function reportSession(session, analysis, maxSteps) {
  const lines = []
  lines.push(`## ${session.id}`)
  lines.push(`workspace: ${session.workspace}`)
  const turns = new Set(analysis.steps.map(step => step.turn))
  lines.push(`turns ${turns.size} · steps ${analysis.steps.length} · overall cache hit ${formatPercent(analysis.hit)} `
    + `(cached ${formatNumber(analysis.totalCached)} / prompt ${formatNumber(analysis.totalPrompt)})`)
  lines.push('')
  const changed = analysis.steps.filter(step => step.transition !== undefined)
  lines.push(`request-header records: ${analysis.headers.length} · steps directly after a header change: ${changed.length}`)
  for (const header of analysis.headers) {
    const delta = header.added.length + header.removed.length === 0
      ? 'same tool names'
      : `+${header.added.length} -${header.removed.length}`
    lines.push(`- seq ${header.seq} · ${header.reason} · ${header.names.length} tools · ${delta}`
      + `${header.added.length === 0 ? '' : ` · added: ${header.added.join(', ')}`}`
      + `${header.removed.length === 0 ? '' : ` · removed: ${header.removed.join(', ')}`}`)
  }
  lines.push('')
  const shown = analysis.steps.slice(0, maxSteps)
  lines.push('| step | prompt | cached | hit | header | flag |')
  lines.push('| --- | ---: | ---: | ---: | --- | --- |')
  let previous = undefined
  for (const step of shown) {
    const prompt = promptTokens(step)
    const drop = previous !== undefined && previous.cacheReadTokens > 1024 && step.cacheReadTokens < previous.cacheReadTokens * 0.5
    const transition = step.transition !== undefined
    const flags = transition && drop ? 'header+drop' : transition ? 'header' : drop ? 'cache drop' : ''
    lines.push(`| ${step.turn}/${step.step} | ${formatNumber(prompt)} | ${formatNumber(step.cacheReadTokens)} | ${formatPercent(percent(step.cacheReadTokens, prompt))} `
      + `| ${step.transition === undefined ? '' : `${step.transition.reason} (${step.transition.names.length})`} | ${flags} |`)
    previous = step
  }
  if (analysis.steps.length > shown.length) lines.push(`| … ${analysis.steps.length - shown.length} more steps omitted | | | | | |`)
  lines.push('')

  const transitionSteps = analysis.steps.filter(step => step.transition !== undefined)
  if (transitionSteps.length > 0) {
    const cost = transitionSteps.reduce((sum, step) => sum + step.inputTokens, 0)
    lines.push(`Uncached input on header-change steps: ${formatNumber(cost)} tokens across ${transitionSteps.length} steps.`)
    for (const step of transitionSteps) {
      lines.push(`- ${step.turn}/${step.step}: prompt ${formatNumber(promptTokens(step))}, cached ${formatNumber(step.cacheReadTokens)} `
        + `(${formatPercent(percent(step.cacheReadTokens, promptTokens(step)))}) · ${step.transition.reason} · ${step.transition.names.length} tools`)
    }
    const other = analysis.steps.filter(step => step.transition === undefined)
    const otherPrompt = other.reduce((sum, step) => sum + promptTokens(step), 0)
    const otherCached = other.reduce((sum, step) => sum + step.cacheReadTokens, 0)
    lines.push(`Cache hit on steps without a header change: ${formatPercent(percent(otherCached, otherPrompt))} (${other.length} steps).`)
    lines.push('')
  }
  const worst = [...analysis.steps]
    .map(step => ({ step, hit: percent(step.cacheReadTokens, promptTokens(step)) ?? 0 }))
    .sort((left, right) => left.hit - right.hit)
    .slice(0, 3)
  lines.push('Lowest-hit steps:')
  for (const { step, hit } of worst) {
    lines.push(`- ${step.turn}/${step.step}: ${formatPercent(hit)} of ${formatNumber(promptTokens(step))} prompt tokens cached`)
  }
  return lines.join('\n')
}

function summarize(analysis) {
  const transitionSteps = analysis.steps.filter(step => step.transition !== undefined)
  const stable = analysis.steps.filter(step => step.transition === undefined)
  const stableHit = percent(
    stable.reduce((sum, step) => sum + step.cacheReadTokens, 0),
    stable.reduce((sum, step) => sum + promptTokens(step), 0),
  )
  return {
    steps: analysis.steps.length,
    hit: analysis.hit,
    headers: analysis.headers.length,
    stableHit,
    transitionSteps: transitionSteps.length,
  }
}

function main() {
  const options = parseArguments(process.argv.slice(2))
  const sessions = listSessions()
  if (sessions.length === 0) {
    console.error(`no session logs under ${sessionRoot()}`)
    process.exitCode = 1
    return
  }
  const selected = options.all
    ? sessions.slice(0, options.limit)
    : options.ids.length === 0
      ? sessions.slice(0, options.limit)
      : sessions.filter(session => options.ids.some(id => session.id === id || session.id.includes(id)))
  if (selected.length === 0) {
    console.error(`no session matched ${options.ids.join(', ')}`)
    process.exitCode = 1
    return
  }
  if (options.json) {
    console.log(JSON.stringify(selected.map(session => {
      const analysis = analyze(readEvents(session))
      return { id: session.id, workspace: session.workspace, ...summarize(analysis) }
    }), null, 2))
    return
  }
  if (options.ids.length === 0 && !options.all) {
    console.log(`# Recent sessions (${sessionRoot()})\n`)
    console.log('| session | workspace | steps | headers | hit | hit without header change |')
    console.log('| --- | --- | ---: | ---: | ---: | ---: |')
    for (const session of selected) {
      const summary = summarize(analyze(readEvents(session)))
      console.log(`| ${session.id} | ${session.workspace} | ${summary.steps} | ${summary.headers} | ${formatPercent(summary.hit)} | ${formatPercent(summary.stableHit)} |`)
    }
    console.log('\nInspect one with: pnpm run cache-report <session-id>')
    return
  }
  for (const session of selected) {
    console.log(reportSession(session, analyze(readEvents(session)), options.maxSteps))
    console.log('')
  }
}

main()
