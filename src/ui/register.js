const inject = ['slots', 'locale', 'connection']

function apply(ctx) {
  ctx.effect(mountStyles)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-progressive-tools: dictionaries')
  const t = ctx.locale.bind(NS)
  const loadCatalog = () => loadTools(ctx)
  const saveTools = updated => callRemote(ctx, 'setTools', {
    visible: updated.visible,
    disabled: updated.disabled,
  })
  ctx.slots.inject(SLOT, () => ctx.slots.register({
    name: SLOT,
    key: PACKAGE,
    locale: NS,
    inject: () => ({ loadCatalog, saveTools, t }),
  }, ConfigurationPage))
}

return { inject, apply }
