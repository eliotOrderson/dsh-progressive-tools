function ConfigurationPage(props) {
  const { view, loadCatalog, saveTools, t } = props
  const [patterns, setPatterns] = useState(null)
  const [disabled, setDisabled] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('idle')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [expanded, setExpanded] = useState({ enabled: true, pending: true, disabled: true })
  const [expandedGroups, setExpandedGroups] = useState({})
  const alive = useRef(true)
  const touched = useRef(false)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (status !== 'saved') return
    const timer = setTimeout(() => { if (alive.current) setStatus('idle') }, 2500)
    return () => clearTimeout(timer)
  }, [status])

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
  const visible = useMemo(() => {
    if (catalog === null) return new Set()
    // Once the page has both lists, they are the authority: the catalog's
    // per-tool flags are a load-time snapshot and go stale after a save.
    if (patterns === null || disabled === null) {
      return new Set(catalog.tools.filter(tool => tool.fixed || tool.enabled).map(tool => tool.name))
    }
    return surfaceNames(catalog.tools, patterns, catalog.autoload === true, effectiveDisabled)
  }, [catalog, patterns, disabled, effectiveDisabled])
  const byFixedThenName = (left, right) =>
    Number(right.fixed) - Number(left.fixed) || left.name.localeCompare(right.name)
  const active = catalog === null ? [] : catalog.tools.filter(tool => visible.has(tool.name)).sort(byFixedThenName)
  const disabledTools = catalog === null
    ? []
    : catalog.tools.filter(tool => !tool.fixed && effectiveDisabled.has(tool.name))
  const pending = catalog === null
    ? []
    : catalog.tools.filter(tool => !visible.has(tool.name) && !effectiveDisabled.has(tool.name)).sort(byFixedThenName)
  const pendingGroups = catalog === null ? { builtin: [], plugins: [] } : classifyTools(pending)

  function toggleSection(section) {
    setExpanded(current => ({ ...current, [section]: !current[section] }))
  }

  function toggleGroup(group) {
    setExpandedGroups(current => ({ ...current, [group]: !current[group] }))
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
    setStatus('saving')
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
    if (result.saved) setStatus('saved')
    else {
      setPatterns(previous.patterns)
      setDisabled(previous.disabled)
      setStatus('idle')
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
  const enabledTitle = t('enabled', { count: String(active.length) })
  const pendingTitle = t('pending', { count: String(pending.length) })
  const pendingBody = pending.length === 0
    ? h('p', { className: CLASSES.help }, t('emptyPending'))
    : h(React.Fragment, null,
      pendingGroups.builtin.length === 0 ? null : h(React.Fragment, null,
        h('h5', { className: CLASSES.sourceTitle }, t('builtinTools')),
        pendingGroups.builtin.map((group) => {
          const title = t(group.labelKey)
          const key = `builtin:${group.id}`
          return h(ToolGroup, {
            key,
            ...groupProps(key, `dpt-group-${group.id}`, title, group),
          })
        })),
      pendingGroups.plugins.length === 0 ? null : h(React.Fragment, null,
        h('h5', { className: CLASSES.sourceTitle }, t('pluginTools')),
        pendingGroups.plugins.map((group) => {
          const title = group.labelKey !== null
            ? t(group.labelKey)
            : group.label === null ? t('groupOther') : group.label
          const key = `plugin:${group.id}`
          return h(ToolGroup, {
            key,
            ...groupProps(key, `dpt-group-plugin-${group.id}`, title, group),
          })
        })))
  const disabledTitle = t('disabled', { count: String(disabledTools.length) })
  const disabledBody = disabledTools.length === 0
    ? h('p', { className: CLASSES.help }, t('emptyDisabled'))
    : renderRows(disabledTools)

  return h('section', { className: CLASSES.root },
    h('header', { className: CLASSES.header },
      h('h3', { className: CLASSES.title }, t('title')),
      h('p', { className: CLASSES.description }, t('description')),
      catalog !== null && catalog.autoload === true
        ? h('p', { className: CLASSES.help, role: 'status' }, t('autoload'))
        : null),
    status === 'saving' ? h('p', { className: CLASSES.help, role: 'status' }, t('saving')) : null,
    status === 'saved' ? h('p', { className: CLASSES.saved, role: 'status' }, t('saved')) : null,
    failure === '' ? null : h(React.Fragment, null,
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
    catalog === null ? null : h(React.Fragment, null,
      h(ToolSection, {
        id: 'dpt-enabled-tools',
        title: enabledTitle,
        expanded: expanded.enabled,
        toggleLabel: expanded.enabled ? t('collapseSection', { section: enabledTitle }) : t('expandSection', { section: enabledTitle }),
        onToggle: () => toggleSection('enabled'),
        body: enabledBody,
      }),
      h(ToolSection, {
        id: 'dpt-pending-tools',
        title: pendingTitle,
        expanded: expanded.pending,
        toggleLabel: expanded.pending ? t('collapseSection', { section: pendingTitle }) : t('expandSection', { section: pendingTitle }),
        onToggle: () => toggleSection('pending'),
        body: pendingBody,
      }),
      h(ToolSection, {
        id: 'dpt-disabled-tools',
        title: disabledTitle,
        expanded: expanded.disabled,
        toggleLabel: expanded.disabled ? t('collapseSection', { section: disabledTitle }) : t('expandSection', { section: disabledTitle }),
        onToggle: () => toggleSection('disabled'),
        body: disabledBody,
      })),
    catalog !== null ? h('p', { className: CLASSES.footnote }, t('total', { count: String(catalog.tools.length) })) : null)
}
