import { Fragment, h, useEffect, useMemo, useRef, useState } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { ToolCatalog, ToolGroup, ToolOverview, ToolRow, ToolSection } from '../components/index.js'
import { ClearIcon, SearchIcon } from '../components/icons.js'
import { groupPending } from '../grouping.js'
import { nextSurface } from '../../shared/surface.js'
import { catalogFromIndex } from '../../shared/search-catalog.js'
import { searchTools } from '../../catalog/search.js'
import { deriveView } from './model.js'
import { pollSave } from './save.js'
import { messageOf } from '../utils.js'

export function ConfigurationPage(props) {
  const { view, loadCatalog, saveTools, t } = props
  const [patterns, setPatterns] = useState(null)
  const [disabled, setDisabled] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState({ enabled: true, pending: false, disabled: true })
  const [expandedGroups, setExpandedGroups] = useState({})
  const alive = useRef(true)
  const touched = useRef(false)
  const searchInput = useRef(null)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setQuery('')
    loadCatalog()
      .then((next) => {
        if (cancelled) return
        setCatalog(next)
        setFailure('')
        if (!touched.current) {
          setPatterns([...next.patterns])
          setDisabled(Array.isArray(next.disabled) ? [...next.disabled] : [])
        }
      })
      .catch((problem) => {
        if (!cancelled) setFailure(t('unavailable', { reason: messageOf(problem) }))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [loadCatalog, attempt])

  const effective = useMemo(() => patterns ?? [], [patterns])
  const effectiveDisabled = useMemo(() => new Set(disabled ?? []), [disabled])
  const derived = useMemo(() => deriveView(catalog, patterns, disabled), [catalog, patterns, disabled])
  const searchCatalog = useMemo(
    () => catalog === null || catalog.search === undefined ? null : catalogFromIndex(catalog.search),
    [catalog],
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
  const searching = searchCatalog !== null && query.trim() !== ''
  const filtered = useMemo(() => {
    if (searchState === null) return derived
    const pick = tools => tools.filter(tool => searchState.names.has(tool.name))
    const byRank = (left, right) =>
      (searchState.rank.get(left.name) ?? Number.MAX_SAFE_INTEGER)
      - (searchState.rank.get(right.name) ?? Number.MAX_SAFE_INTEGER)
      || left.name.localeCompare(right.name)
    const pendingList = pick(derived.pending).sort(byRank)
    return {
      ...derived,
      active: pick(derived.active).sort(byRank),
      disabledTools: pick(derived.disabledTools).sort(byRank),
      pending: pendingList,
      pendingGroups: groupPending(pendingList, catalog.groups ?? []),
    }
  }, [derived, searchState, catalog])
  const { visible, active, disabledTools, pending, pendingGroups } = filtered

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

  function groupDomId(group) {
    return group.kind === 'builtin'
      ? `dpt-group-${group.id.replace('builtin:', '')}`
      : `dpt-group-${group.id.replaceAll(':', '-')}`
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

  async function setToolState(tool, next) {
    if (busy || catalog === null || patterns === null || disabled === null) return
    const updated = nextSurface(
      catalog.tools,
      effective,
      disabled,
      catalog.autoload === true,
      tool.name,
      next,
    )
    const previous = { patterns: effective, disabled: [...disabled] }
    touched.current = true
    setPatterns(updated.visible)
    setDisabled(updated.disabled)
    setBusy(true)
    setFailure('')
    const result = await pollSave({
      alive,
      loadCatalog,
      saveTools,
      updated,
      onCatalog: setCatalog,
      onPatterns: setPatterns,
      onDisabled: setDisabled,
    })
    if (!result.settled) return
    if (!result.saved) {
      setPatterns(previous.patterns)
      setDisabled(previous.disabled)
      setFailure(result.outcome !== null && !result.outcome.ok
        ? messageOf(result.outcome.problem)
        : t('timeout', { seconds: '12' }))
    }
    setBusy(false)
  }

  if (view === 'summary') return h('p', { className: CLASSES.description }, t('summary'))

  function renderRows(entries) {
    return h('ul', { className: CLASSES.list }, entries.map(tool => h(ToolRow, {
      key: tool.name,
      tool,
      t,
      busy,
      autoload: catalog.autoload === true,
      state: effectiveDisabled.has(tool.name)
        ? 'disabled'
        : visible.has(tool.name) ? 'enabled' : 'pending',
      onState: setToolState,
    })))
  }

  const enabledBody = active.length === 0
    ? h('p', { className: CLASSES.help }, t('emptyEnabled'))
    : renderRows(active)
  const enabledLabel = t('enabledLabel')
  const disabledLabel = t('disabledLabel')
  const enabledTitle = t('enabled', { count: String(active.length) })
  const pendingTitle = t('pending', { count: String(pending.length) })
  const pendingBody = pending.length === 0
    ? h('p', { className: CLASSES.help }, t('emptyPending'))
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
  const disabledTitle = t('disabled', { count: String(disabledTools.length) })
  const disabledBody = disabledTools.length === 0
    ? h('p', { className: CLASSES.help }, t('emptyDisabled'))
    : renderRows(disabledTools)
  const disabledSection = h(ToolSection, {
    id: 'dpt-disabled-tools',
    label: disabledLabel,
    count: disabledTools.length,
    tone: 'disabled',
    expanded: sectionExpanded('disabled'),
    toggleLabel: sectionExpanded('disabled') ? t('collapseSection', { section: disabledTitle }) : t('expandSection', { section: disabledTitle }),
    onToggle: () => toggleSection('disabled'),
    body: disabledBody,
    headingLevel: 5,
    locked: searching,
  })
  const catalogUnit = pending.length === 1 ? t('catalogUnitOne') : t('catalogUnit')
  const catalogSegments = [...pendingGroups.builtin, ...pendingGroups.plugins].map(group => group.tools.length)

  return h('section', { className: CLASSES.root },
    h('header', { className: CLASSES.header },
      h('h3', { className: CLASSES.title }, t('title')),
      h('p', { className: CLASSES.description }, t('description')),
      catalog !== null && catalog.autoload === true
        ? h('p', { className: CLASSES.help, role: 'status' }, t('autoload'))
        : null),
    failure === '' ? null : h(Fragment, null,
      h('p', { className: CLASSES.error, role: 'alert' }, failure),
      h('button', {
        type: 'button',
        className: CLASSES.retry,
        onClick: () => {
          setFailure('')
          setAttempt(value => value + 1)
        },
      }, t('refresh'))),
    catalog !== null ? null : (loading
      ? h('p', { className: CLASSES.help, role: 'status' }, t('loading'))
      : h('button', {
        type: 'button',
        className: CLASSES.retry,
        onClick: () => {
          setFailure('')
          setAttempt(value => value + 1)
        },
      }, t('retry'))),
    catalog === null ? null : h(Fragment, null,
      searchCatalog === null ? null : h('div', { className: CLASSES.sessionBar },
        h('div', { className: CLASSES.searchField },
          h(SearchIcon, { className: CLASSES.searchIcon }),
          h('input', {
            className: CLASSES.search,
            type: 'search',
            value: query,
            'aria-label': t('searchLabel'),
            placeholder: t('searchPlaceholder'),
            autoComplete: 'off',
            spellCheck: false,
            disabled: loading,
            ref: searchInput,
            onChange: event => setQuery(event.target.value),
          }),
          query === '' ? null : h('button', {
            type: 'button',
            className: CLASSES.searchClear,
            'aria-label': t('searchClear'),
            onClick: () => {
              setQuery('')
              searchInput.current?.focus()
            },
          }, h(ClearIcon)))),
      h(ToolOverview, {
        counts: {
          enabled: active.length,
          pending: pending.length,
          disabled: disabledTools.length,
        },
        t,
      }),
      searching && active.length + pending.length + disabledTools.length === 0
        ? h('p', { className: CLASSES.searchEmpty }, t('noMatches'))
        : h(Fragment, null,
          h(ToolSection, {
            id: 'dpt-enabled-tools',
            label: enabledLabel,
            count: active.length,
            tone: 'enabled',
            expanded: sectionExpanded('enabled'),
            toggleLabel: sectionExpanded('enabled') ? t('collapseSection', { section: enabledTitle }) : t('expandSection', { section: enabledTitle }),
            onToggle: () => toggleSection('enabled'),
            body: enabledBody,
            locked: searching,
          }),
          h(ToolCatalog, {
            id: 'dpt-pending-tools',
            label: t('pendingCatalog'),
            description: t('pendingCatalogDescription'),
            count: pending.length,
            unitLabel: catalogUnit,
            segments: catalogSegments,
            expanded: sectionExpanded('pending'),
            toggleLabel: sectionExpanded('pending') ? t('collapseSection', { section: pendingTitle }) : t('expandSection', { section: pendingTitle }),
            onToggle: () => toggleSection('pending'),
            body: h(Fragment, null, pendingBody, disabledSection),
            locked: searching,
          }))))
  }
