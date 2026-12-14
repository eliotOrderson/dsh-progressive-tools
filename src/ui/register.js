import { NS, PACKAGE, SLOT } from './bootstrap.js'
import { en, zh } from './i18n/index.js'
import { callRemote, loadTools } from './remote.js'
import { ConfigurationPage } from './page/page.js'
import { mountStyles } from './styles/mount.js'

export const inject = ['slots', 'locale', 'connection']

export function apply(ctx) {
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
