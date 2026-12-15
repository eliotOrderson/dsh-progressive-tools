import { NS, PACKAGE, SLOT } from './bootstrap.js'
import { SESSION_OVERRIDES_PROJECTION_KEY } from '../shared/session.js'
import { en, zh } from './i18n/index.js'
import { callRemote, clearSessionTools, loadSessionCatalog, loadTools, saveSessionTool } from './remote.js'
import { ConfigurationPage } from './page/page.js'
import { mountStyles } from './styles/mount.js'
import { toolSelectionDefinition } from './session/definition.js'
import { SessionToolSelectionPage } from './session/page.js'
import { SessionToolsTabTitle } from './session/title.js'

export const inject = ['slots', 'locale', 'connection']

function subscribeOverrides(ctx, sessionId, listener) {
  let stopped = false
  let unsubscribe = undefined
  let timer = undefined
  const attach = () => {
    if (stopped || unsubscribe !== undefined) return
    const live = ctx.sessions.binding(sessionId)?.session
    const face = live?.projections.faceOf(SESSION_OVERRIDES_PROJECTION_KEY)
    if (face === undefined) return
    unsubscribe = face.subscribe(() => listener(face.getSnapshot()))
    if (timer !== undefined) { clearInterval(timer); timer = undefined }
    listener(face.getSnapshot())
  }
  attach()
  if (unsubscribe === undefined) timer = setInterval(attach, 1000)
  return () => {
    stopped = true
    if (timer !== undefined) clearInterval(timer)
    if (unsubscribe !== undefined) unsubscribe()
  }
}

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
  ctx.inject(['sidebarRightTabs', 'sessions'], (scope) => {
    const load = id => loadSessionCatalog(scope, id)
    const save = (id, name, state) => saveSessionTool(scope, id, name, state)
    const clear = id => clearSessionTools(scope, id)
    const subscribe = (id, listener) => subscribeOverrides(scope, id, listener)
    scope.effect(() => scope.sidebarRightTabs.register(toolSelectionDefinition(t)), 'dsh-progressive-tools: session tool selection type')
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: PACKAGE,
      locale: NS,
      inject: (sessionId) => ({
        sessionId,
        loadSessionCatalog: load,
        saveSessionTool: save,
        clearSessionTools: clear,
        subscribeOverrides: subscribe,
        t,
      }),
    }, SessionToolSelectionPage)), 'dsh-progressive-tools: session tool selection page')
    scope.effect(() => scope.slots.inject('sidebar.right.pane.tab.title', () => scope.slots.register({
      name: 'sidebar.right.pane.tab.title',
      key: PACKAGE,
    }, SessionToolsTabTitle)), 'dsh-progressive-tools: session tool selection title')
  })
}
