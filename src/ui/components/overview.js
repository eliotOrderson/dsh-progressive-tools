import { h } from '../bootstrap.js'
import { CLASSES } from '../styles/classes.js'

const STATES = ['enabled', 'pending', 'disabled']

export function ToolOverview({ counts, t }) {
  const values = Object.fromEntries(STATES.map(state => [state, Math.max(0, Number(counts[state] ?? 0))]))
  const labels = {
    enabled: t('enabledLabel'),
    pending: t('pendingLabel'),
    disabled: t('disabledLabel'),
  }
  return h('div', {
    className: CLASSES.overview,
    role: 'group',
    'aria-label': t('overviewLabel'),
  },
    h('div', { className: CLASSES.overviewLegend },
      STATES.map(state => h('span', {
        key: state,
        className: CLASSES.overviewItem,
        'data-state': state,
      },
        h('i', { 'aria-hidden': true }),
        labels[state],
        ' ',
        h('span', { className: CLASSES.overviewCount }, String(values[state]))))),
    h('div', {
      className: CLASSES.overviewTrack,
      'aria-hidden': true,
    },
      STATES.filter(state => values[state] > 0).map(state => h('span', {
        key: state,
        'data-state': state,
        style: { flexGrow: values[state], flexBasis: 0 },
      }))))
}
