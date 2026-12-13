function ConfigurationPage(props) {
  const { view, loadCatalog, saveTools, t } = props
  const [patterns, setPatterns] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('idle')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [expanded, setExpanded] = useState({ enabled: true, pending: true })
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
        if (!touched.current) setPatterns([...next.patterns])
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
  const visible = useMemo(() => {
    if (catalog === null) return new Set()
    // Once the page has a pattern list, it is the authority: the catalog's
    // per-tool flags are a load-time snapshot and go stale after a save.
    if (patterns === null) {
      return new Set(catalog.tools.filter(tool => tool.fixed || tool.enabled).map(tool => tool.name))
    }
    return surfaceNames(catalog.tools, patterns, catalog.autoload === true)
  }, [catalog, patterns])
  const byFixedThenName = (left, right) =>
    Number(right.fixed) - Number(left.fixed) || left.name.localeCompare(right.name)
  const active = catalog === null ? [] : catalog.tools.filter(tool => visible.has(tool.name)).sort(byFixedThenName)
  const pending = catalog === null ? [] : catalog.tools.filter(tool => !visible.has(tool.name)).sort(byFixedThenName)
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

  async function toggle(tool, next) {
    if (busy || catalog === null || patterns === null) return
    const updated = nextPatterns(catalog.tools, effective, catalog.autoload === true, tool.name, next)
    const previous = effective
    touched.current = true
    setPatterns(updated)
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
    })
    if (!result.settled) return
    if (result.saved) setStatus('saved')
    else {
      setPatterns(previous)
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
      enabled: visible.has(tool.name),
      onToggle: toggle,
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
      })),
    catalog !== null ? h('p', { className: CLASSES.footnote }, t('total', { count: String(catalog.tools.length) })) : null)
}
