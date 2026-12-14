import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'
import { ToolStateControl } from './control.js'

function fixedLabel(tool, t) {
  if (tool.fixedReason === 'plugin') return t('fixedPlugin')
  if (tool.fixedReason === 'agent-scope') return t('fixedAgentScope')
  return t('fixed')
}

function fixedHint(tool, t) {
  if (tool.fixedReason === 'plugin') return t('fixedPluginHint')
  if (tool.fixedReason === 'agent-scope') return t('fixedAgentScopeHint')
  return t('fixedHint')
}

export function ToolRow({ tool, state, busy, t, onState, autoload }) {
  const description = typeof tool.description === 'string' ? tool.description : ''
  return h('li', { className: CLASSES.row },
    h('span', { className: CLASSES.rowText },
      h('span', { className: CLASSES.rowName },
        tool.name,
        tool.fixed ? h('span', { className: CLASSES.chip }, fixedLabel(tool, t)) : null),
      description === '' ? null : h('span', { className: CLASSES.rowMeta, title: description }, description)),
    h(ToolStateControl, {
      name: tool.name,
      state,
      disabled: busy || tool.fixed || autoload === true,
      label: t('stateLabel', { name: tool.name }),
      hint: tool.fixed ? fixedHint(tool, t) : t('disableHint'),
      t,
      onChange: next => onState(tool, next),
    }))
}
