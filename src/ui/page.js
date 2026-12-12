function ConfigurationPage(props) {
  const { view, loadCatalog, saveTools, t } = props
  const [patterns, setPatterns] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('idle')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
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
      h('section', { className: CLASSES.section },
        h('h4', { className: CLASSES.sectionTitle }, t('enabled', { count: String(active.length) })),
        active.length === 0
          ? h('p', { className: CLASSES.help }, t('emptyEnabled'))
          : renderRows(active)),
      h('section', { className: CLASSES.section },
        h('h4', { className: CLASSES.sectionTitle }, t('pending', { count: String(pending.length) })),
        pending.length === 0
          ? h('p', { className: CLASSES.help }, t('emptyPending'))
          : renderRows(pending))),
    catalog !== null ? h('p', { className: CLASSES.footnote }, t('total', { count: String(catalog.tools.length) })) : null)
}
