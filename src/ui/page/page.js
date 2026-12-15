import { Fragment, h, useEffect, useMemo, useRef, useState } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { ToolCatalog, ToolGroup, ToolOverview, ToolRow, ToolSection } from '../components/index.js'
import { nextSurface } from '../../shared/surface.js'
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
  const [expanded, setExpanded] = useState({ enabled: true, pending: false, disabled: true })
  const [expandedGroups, setExpandedGroups] = useState({})
  const alive = useRef(true)
  const touched = useRef(false)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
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
  const { visible, active, disabledTools, pending, pendingGroups } = derived

  function toggleSection(section) {
    setExpanded(current => ({ ...current, [section]: !current[section] }))
  }

  function toggleGroup(group) {
    setExpandedGroups(current => ({ ...current, [group]: !current[group] }))
  }

  function groupDomId(group) {
    return group.kind === 'builtin'
      ? `dpt-group-${group.id.replace('builtin:', '')}`
      : `dpt-group-${group.id.replaceAll(':', '-')}`
  }

  function groupProps(key, id, title, group) {
    return {
      id,
      title,
      count: group.tools.length,
      expanded: expandedGroups[key] === true,
      toggleLabel: expandedGroups[key] === true
        ? t('collapseSection', { section: title })
        : t('expandSection', { section: title }),
      onToggle: () => toggleGroup(key),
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
    expanded: expanded.disabled,
    toggleLabel: expanded.disabled ? t('collapseSection', { section: disabledTitle }) : t('expandSection', { section: disabledTitle }),
    onToggle: () => toggleSection('disabled'),
    body: disabledBody,
    headingLevel: 5,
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
      h(ToolOverview, {
        counts: {
          enabled: active.length,
          pending: pending.length,
          disabled: disabledTools.length,
        },
        t,
      }),
      h(ToolSection, {
        id: 'dpt-enabled-tools',
        label: enabledLabel,
        count: active.length,
        tone: 'enabled',
        expanded: expanded.enabled,
        toggleLabel: expanded.enabled ? t('collapseSection', { section: enabledTitle }) : t('expandSection', { section: enabledTitle }),
        onToggle: () => toggleSection('enabled'),
        body: enabledBody,
      }),
      h(ToolCatalog, {
        id: 'dpt-pending-tools',
        label: t('pendingCatalog'),
        description: t('pendingCatalogDescription'),
        count: pending.length,
        unitLabel: catalogUnit,
        segments: catalogSegments,
        expanded: expanded.pending,
        toggleLabel: expanded.pending ? t('collapseSection', { section: pendingTitle }) : t('expandSection', { section: pendingTitle }),
        onToggle: () => toggleSection('pending'),
        body: h(Fragment, null, pendingBody, disabledSection),
      })))
}
