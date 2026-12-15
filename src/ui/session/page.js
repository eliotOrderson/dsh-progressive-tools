import { Fragment, h, useEffect, useMemo, useRef, useState } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { ToolCatalog, ToolGroup, ToolOverview, ToolRow, ToolSection } from '../components/index.js'
import { ClearIcon, SearchIcon } from '../components/icons.js'
import { SessionToolsIcon } from './icon.js'
import { groupPending } from '../grouping.js'
import { catalogFromIndex } from '../../shared/search-catalog.js'
import { searchTools } from '../../catalog/search.js'
import { withSessionTool } from '../../shared/session.js'
import { withSessionStates } from '../../shared/session-surface.js'
import { messageOf } from '../utils.js'

function byFixedThenName(left, right) {
  return Number(right.fixed) - Number(left.fixed) || left.name.localeCompare(right.name)
}

function groupDomId(group) {
  return group.kind === 'builtin'
    ? `dpt-session-group-${group.id.replace('builtin:', '')}`
    : `dpt-session-group-${group.id.replaceAll(':', '-')}`
}

export function SessionToolSelectionPage(props) {
  const { sessionId, t, loadSessionCatalog, saveSessionTool, clearSessionTools, subscribeOverrides } = props
  const [snapshot, setSnapshot] = useState(null)
  const [overrides, setOverrides] = useState([])
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState({ enabled: true, pending: false, disabled: true })
  const [expandedGroups, setExpandedGroups] = useState({})
  const alive = useRef(true)
  const busyRef = useRef(false)
  const revisionRef = useRef(null)
  const latestProjection = useRef(null)
  const searchInput = useRef(null)
  const sessionRef = useRef(sessionId)
  sessionRef.current = sessionId
  const snapshotReady = snapshot !== null && snapshot.sessionId === sessionId

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setSnapshot(null)
    setOverrides([])
    setBusy(false)
    busyRef.current = false
    revisionRef.current = null
    latestProjection.current = null
    setFailure('')
    setQuery('')
    setExpanded({ enabled: true, pending: false, disabled: true })
    setExpandedGroups({})
    loadSessionCatalog(sessionId)
      .then((next) => {
        if (cancelled || !alive.current) return
        setSnapshot(next)
        setOverrides(Array.isArray(next.overrides) ? [...next.overrides] : [])
        revisionRef.current = next.revision ?? null
      })
      .catch((problem) => {
        if (!cancelled && alive.current) setFailure(t('unavailable', { reason: messageOf(problem) }))
      })
      .finally(() => {
        if (!cancelled && alive.current) setLoading(false)
      })
    return () => { cancelled = true }
  }, [sessionId, attempt, loadSessionCatalog])

  useEffect(() => {
    if (!snapshotReady) return
    return subscribeOverrides(sessionId, (projected) => {
      if (!alive.current || sessionRef.current !== sessionId) return
      if (projected === null || typeof projected !== 'object' || !Array.isArray(projected.tools)) return
      const current = { revision: projected.revision ?? null, tools: [...projected.tools] }
      latestProjection.current = current
      if (busyRef.current) return
      const revision = current.revision
      if (revision === null) return
      if (revisionRef.current === null || revision > revisionRef.current) {
        revisionRef.current = revision
        setOverrides(current.tools)
      }
    })
  }, [sessionId, snapshotReady, subscribeOverrides])

  useEffect(() => {
    if (!snapshotReady) return
    const onFocus = () => {
      if (busyRef.current || !alive.current) return
      loadSessionCatalog(sessionId)
        .then((next) => {
          if (!alive.current || sessionRef.current !== sessionId || busyRef.current) return
          const revision = next.revision ?? null
          if (revision !== null && revisionRef.current !== null && revision < revisionRef.current) return
          setSnapshot(next)
          setOverrides(Array.isArray(next.overrides) ? [...next.overrides] : [])
          revisionRef.current = revision
        })
        .catch(() => {})
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [sessionId, loadSessionCatalog, snapshotReady])

  const searchCatalog = useMemo(
    () => snapshot === null ? null : catalogFromIndex(snapshot.search),
    [snapshot],
  )
  const searchState = useMemo(() => {
    const text = query.trim()
    if (searchCatalog === null || text === '') return null
    const matches = searchTools(searchCatalog, text, Number.MAX_SAFE_INTEGER)
    return {
      names: new Set(matches.map(match => match.name)),
      rank: new Map(matches.map((match, index) => [match.name, index])),
    }
  }, [searchCatalog, query])

  async function adoptLatestProjection() {
    const latest = latestProjection.current
    latestProjection.current = null
    if (latest === null) return false
    if (latest.revision === null) return false
    if (revisionRef.current !== null && latest.revision <= revisionRef.current) return false
    revisionRef.current = latest.revision
    setOverrides(latest.tools)
    return true
  }

  function beginBusy() {
    busyRef.current = true
    setBusy(true)
    setFailure('')
  }

  async function afterWrite(forSession) {
    if (!alive.current || sessionRef.current !== forSession) return
    busyRef.current = false
    setBusy(false)
    await adoptLatestProjection()
  }

  async function changeTool(tool, next) {
    if (busyRef.current || snapshot === null || tool.fixed) return
    const previous = overrides
    setOverrides(withSessionTool(overrides, tool.name, next))
    beginBusy()
    let saved = false
    try {
      const result = await saveSessionTool(sessionId, tool.name, next)
      if (!alive.current || sessionRef.current !== sessionId) return
      if (result && Array.isArray(result.overrides)) {
        revisionRef.current = result.revision ?? revisionRef.current
        setOverrides([...result.overrides])
      }
      saved = true
    } catch (problem) {
      if (!alive.current || sessionRef.current !== sessionId) return
      setFailure(t('sessionSaveFailed', { reason: messageOf(problem) }))
    } finally {
      if (alive.current && sessionRef.current === sessionId) {
        if (!saved) {
          const adopted = await adoptLatestProjection()
          if (!adopted) setOverrides(previous)
        }
        await afterWrite(sessionId)
      }
    }
  }

  async function clearAll() {
    if (busyRef.current || snapshot === null || overrides.length === 0) return
    const previous = overrides
    setOverrides([])
    beginBusy()
    let saved = false
    try {
      const result = await clearSessionTools(sessionId)
      if (!alive.current || sessionRef.current !== sessionId) return
      revisionRef.current = result?.revision ?? revisionRef.current
      setOverrides(result && Array.isArray(result.overrides) ? [...result.overrides] : [])
      saved = true
    } catch (problem) {
      if (!alive.current || sessionRef.current !== sessionId) return
      setFailure(t('sessionSaveFailed', { reason: messageOf(problem) }))
    } finally {
      if (alive.current && sessionRef.current === sessionId) {
        if (!saved) {
          const adopted = await adoptLatestProjection()
          if (!adopted) setOverrides(previous)
        }
        await afterWrite(sessionId)
      }
    }
  }

  const resolved = useMemo(
    () => snapshot === null ? [] : withSessionStates(snapshot.tools, overrides),
    [snapshot, overrides],
  )
  const searching = query.trim() !== ''
  const visible = searchState === null
    ? resolved
    : resolved.filter(tool => searchState.names.has(tool.name))
  const ordered = searchState === null
    ? [...visible].sort(byFixedThenName)
    : [...visible].sort((left, right) =>
      (searchState.rank.get(left.name) ?? Number.MAX_SAFE_INTEGER)
      - (searchState.rank.get(right.name) ?? Number.MAX_SAFE_INTEGER)
      || left.name.localeCompare(right.name))
  const active = ordered.filter(tool => tool.sessionState === 'enabled')
  const pending = ordered.filter(tool => tool.sessionState === 'pending')
  const disabledTools = ordered.filter(tool => tool.sessionState === 'disabled')
  const pendingGroups = snapshot === null ? { builtin: [], plugins: [] } : groupPending(pending, snapshot.groups)
  const editable = snapshot === null ? new Set() : new Set(snapshot.tools.filter(tool => !tool.fixed).map(tool => tool.name))
  const hiddenChoices = overrides.filter(choice => !editable.has(choice.name)).length

  function toggleSection(section) {
    if (searching) return
    setExpanded(current => ({ ...current, [section]: !current[section] }))
  }

  function toggleGroup(group) {
    if (searching) return
    setExpandedGroups(current => ({ ...current, [group]: !current[group] }))
  }

  function sectionExpanded(section) {
    return searching || expanded[section]
  }

  function renderRows(entries) {
    return h('ul', { className: CLASSES.list }, entries.map(tool => h(ToolRow, {
      key: tool.name,
      tool,
      t,
      busy,
      autoload: false,
      state: tool.sessionState,
      onState: (entry, next) => changeTool(entry, next),
      onReset: entry => changeTool(entry, null),
    })))
  }

  function groupProps(key, id, title, group) {
    const open = searching || expandedGroups[key] === true
    return {
      id,
      title,
      count: group.tools.length,
      expanded: open,
      toggleLabel: open
        ? t('collapseSection', { section: title })
        : t('expandSection', { section: title }),
      onToggle: () => toggleGroup(key),
      locked: searching,
      rows: renderRows(group.tools),
    }
  }

  const enabledLabel = t('enabledLabel')
  const disabledLabel = t('disabledLabel')
  const enabledTitle = t('enabled', { count: String(active.length) })
  const pendingTitle = t('pending', { count: String(pending.length) })
  const disabledTitle = t('disabled', { count: String(disabledTools.length) })
  const enabledBody = active.length === 0
    ? h('p', { className: CLASSES.help }, t('sessionEmptyEnabled'))
    : renderRows(active)
  const pendingBody = pending.length === 0
    ? h('p', { className: CLASSES.help }, t('sessionEmptyPending'))
    : h(Fragment, null,
      pendingGroups.builtin.length === 0 ? null : h(Fragment, null,
        h('h5', { className: CLASSES.sourceTitle }, t('builtinTools')),
        pendingGroups.builtin.map((group) => {
          const title = t(group.labelKey)
          return h(ToolGroup, {
            key: group.id,
            ...groupProps(group.id, groupDomId(group), title, group),
          })
        })),
      pendingGroups.plugins.length === 0 ? null : h(Fragment, null,
        h('h5', { className: CLASSES.sourceTitle }, t('pluginTools')),
        pendingGroups.plugins.map((group) => {
          const title = group.labelKey !== null
            ? t(group.labelKey)
            : group.label === null ? t('groupOther') : group.label
          return h(ToolGroup, {
            key: group.id,
            ...groupProps(group.id, groupDomId(group), title, group),
          })
        })))
  const disabledBody = disabledTools.length === 0
    ? h('p', { className: CLASSES.help }, t('sessionEmptyDisabled'))
    : renderRows(disabledTools)
  const disabledSection = h(ToolSection, {
    id: 'dpt-session-disabled-tools',
    label: disabledLabel,
    count: disabledTools.length,
    tone: 'disabled',
    expanded: sectionExpanded('disabled'),
    toggleLabel: sectionExpanded('disabled')
      ? t('collapseSection', { section: disabledTitle })
      : t('expandSection', { section: disabledTitle }),
    onToggle: () => toggleSection('disabled'),
    body: disabledBody,
    headingLevel: 5,
    locked: searching,
  })
  const catalogUnit = pending.length === 1 ? t('catalogUnitOne') : t('catalogUnit')
  const catalogSegments = [...pendingGroups.builtin, ...pendingGroups.plugins].map(group => group.tools.length)
  const stale = snapshot !== null && !snapshotReady
  const showFailure = failure !== '' && !stale

  const top = h('div', { className: CLASSES.sessionTop },
    h('header', { className: CLASSES.header },
      h('span', { className: CLASSES.sessionMark, 'aria-hidden': true },
        h(SessionToolsIcon, { size: 18 })),
      h('div', { className: CLASSES.sessionHeadingText },
        h('h3', { className: CLASSES.title }, t('sessionTitle')),
        h('p', { className: CLASSES.description }, t('sessionDescription')))),
    showFailure ? h('div', { className: CLASSES.alert },
      h('p', { className: CLASSES.error, role: 'alert' }, failure),
      h('button', {
        type: 'button',
        className: CLASSES.retry,
        onClick: () => {
          setFailure('')
          setAttempt(value => value + 1)
        },
      }, snapshotReady ? t('refresh') : t('retry'))) : null,
    snapshotReady ? h(Fragment, null,
      h('div', { className: CLASSES.sessionBar },
        h('div', { className: CLASSES.searchField },
          h(SearchIcon, { className: CLASSES.searchIcon }),
          h('input', {
            className: CLASSES.search,
            type: 'search',
            value: query,
            'aria-label': t('sessionSearchLabel'),
            placeholder: t('sessionSearchPlaceholder'),
            autoComplete: 'off',
            spellCheck: false,
            disabled: loading,
            ref: searchInput,
            onChange: event => setQuery(event.target.value),
          }),
          query === '' ? null : h('button', {
            type: 'button',
            className: CLASSES.searchClear,
            'aria-label': t('sessionSearchClear'),
            onClick: () => {
              setQuery('')
              searchInput.current?.focus()
            },
          }, h(ClearIcon)))),
      h('div', { className: CLASSES.sessionSummary },
        h('p', { className: CLASSES.sessionSummaryText },
          h('span', {
            className: CLASSES.sessionSummaryDot,
            'data-active': overrides.length > 0 ? 'true' : 'false',
            'aria-hidden': true,
          }),
          overrides.length === 0
            ? t('sessionAllInherited')
            : t('sessionCustomized', { count: String(overrides.length) })),
        overrides.length === 0 ? null : h('button', {
          type: 'button',
          className: CLASSES.resetAll,
          disabled: busy,
          onClick: () => { void clearAll() },
        }, t('sessionResetAll'))),
      h(ToolOverview, {
        counts: {
          enabled: active.length,
          pending: pending.length,
          disabled: disabledTools.length,
        },
        t,
      }),
      hiddenChoices === 0 ? null : h('p', { className: CLASSES.help }, t('sessionHiddenChoices', { count: String(hiddenChoices) }))
    ) : null)

  const content = snapshotReady
    ? (searching && visible.length === 0
      ? h('p', { className: CLASSES.searchEmpty }, t('sessionNoMatches'))
      : h(Fragment, null,
        h(ToolSection, {
          id: 'dpt-session-enabled-tools',
          label: enabledLabel,
          count: active.length,
          tone: 'enabled',
          expanded: sectionExpanded('enabled'),
          toggleLabel: sectionExpanded('enabled')
            ? t('collapseSection', { section: enabledTitle })
            : t('expandSection', { section: enabledTitle }),
          onToggle: () => toggleSection('enabled'),
          body: enabledBody,
          locked: searching,
        }),
        h(ToolCatalog, {
          id: 'dpt-session-pending-tools',
          label: t('pendingCatalog'),
          description: t('pendingCatalogDescription'),
          count: pending.length,
          unitLabel: catalogUnit,
          segments: catalogSegments,
          expanded: sectionExpanded('pending'),
          toggleLabel: sectionExpanded('pending')
            ? t('collapseSection', { section: pendingTitle })
            : t('expandSection', { section: pendingTitle }),
          onToggle: () => toggleSection('pending'),
          body: h(Fragment, null, pendingBody, disabledSection),
          locked: searching,
        })))
    : (loading || stale
      ? h('p', { className: CLASSES.help, role: 'status' }, t('loading'))
      : (showFailure ? null : h('button', {
        type: 'button',
        className: CLASSES.retry,
        onClick: () => setAttempt(value => value + 1),
      }, t('retry'))))

  return h('section', { className: `${CLASSES.root} ${CLASSES.session}` },
    top,
    content)
}
