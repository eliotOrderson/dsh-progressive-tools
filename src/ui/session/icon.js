import { h } from '../bootstrap.js'

export function SessionToolsIcon({ size = 22, className } = {}) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': true,
  },
    h('path', { d: 'M4 7h10M18 7h2M4 17h4M12 17h8' }),
    h('circle', { cx: 16, cy: 7, r: 2.1 }),
    h('circle', { cx: 10, cy: 17, r: 2.1 }))
}
