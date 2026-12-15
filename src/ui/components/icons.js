import { h } from '../bootstrap.js'

export function ChevronIcon({ size = 13, className } = {}) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': true,
    focusable: false,
  }, h('path', { d: 'M6 3.5 10.5 8 6 12.5' }))
}

export function SearchIcon({ size = 14, className } = {}) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': true,
    focusable: false,
  },
    h('circle', { cx: 6.8, cy: 6.8, r: 4.2 }),
    h('path', { d: 'm10.1 10.1 3.4 3.4' }))
}

export function ClearIcon({ size = 12, className } = {}) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    className,
    'aria-hidden': true,
    focusable: false,
  }, h('path', { d: 'm4 4 8 8M12 4l-8 8' }))
}

export function CatalogIcon({ size = 18, className } = {}) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className,
    'aria-hidden': true,
    focusable: false,
  },
    h('path', { d: 'm12 3 8 4.5-8 4.5-8-4.5L12 3Z' }),
    h('path', { d: 'm4 12 8 4.5 8-4.5' }),
    h('path', { d: 'm4 16.5 8 4.5 8-4.5' }))
}
