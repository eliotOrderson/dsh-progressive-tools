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

export function ToolRow({ tool, state, busy, t, onState, autoload, onReset }) {
  const description = typeof tool.description === 'string' ? tool.description : ''
  return h('li', { className: CLASSES.row },
    h('span', { className: CLASSES.rowText },
      h('span', { className: CLASSES.rowName },
        h('span', { className: CLASSES.rowNameText }, tool.name),
        tool.fixed ? h('span', { className: CLASSES.chip, 'data-kind': 'fixed' }, fixedLabel(tool, t)) : null,
        !tool.fixed && tool.override !== null && tool.override !== undefined
          ? h('span', { className: CLASSES.chip, 'data-kind': 'session' }, t('sessionOnly'))
          : null),
      description === '' ? null : h('span', { className: CLASSES.rowMeta, title: description }, description),
      !tool.fixed && onReset !== undefined && tool.override !== null && tool.override !== undefined
        ? h('button', {
          type: 'button',
          className: CLASSES.reset,
          'aria-label': `${t('sessionReset')} (${tool.name})`,
          disabled: busy,
          onClick: () => onReset(tool),
        }, t('sessionReset'))
        : null),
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
