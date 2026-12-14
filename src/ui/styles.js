const CLASSES = {
  root: 'dpt-root',
  header: 'dpt-header',
  title: 'dpt-title',
  description: 'dpt-description',
  error: 'dpt-error',
  help: 'dpt-help',
  section: 'dpt-section',
  sectionHeading: 'dpt-section-heading',
  sectionToggle: 'dpt-section-toggle',
  sectionTitle: 'dpt-section-title',
  sectionBody: 'dpt-section-body',
  caret: 'dpt-caret',
  sourceTitle: 'dpt-source-title',
  group: 'dpt-group',
  groupTitle: 'dpt-group-title',
  groupToggle: 'dpt-group-toggle',
  groupCaret: 'dpt-group-caret',
  groupBody: 'dpt-group-body',
  groupLabel: 'dpt-group-label',
  groupCount: 'dpt-group-count',
  list: 'dpt-list',
  row: 'dpt-row',
  rowText: 'dpt-row-text',
  rowName: 'dpt-row-name',
  rowMeta: 'dpt-row-meta',
  chip: 'dpt-chip',
  saved: 'dpt-saved',
  retry: 'dpt-retry',
  footnote: 'dpt-footnote',
}

const CSS = `
.dpt-root{display:grid;gap:12px;color:var(--dsw-alias-label-primary,inherit);font-size:13px;line-height:20px}
.dpt-header{display:grid;gap:2px}
.dpt-title{margin:0;font-size:14px;font-weight:600;line-height:22px}
.dpt-description{margin:0;color:var(--dsw-alias-label-secondary,inherit)}
.dpt-help{margin:0;color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px}
.dpt-error{margin:0;color:var(--dsw-alias-state-error-primary,#d63e3e)}
.dpt-saved{margin:0;color:var(--dsw-alias-state-success-primary,#2a8f5b);font-size:12px;line-height:18px}
.dpt-section{display:grid;gap:8px}
.dpt-section-heading{margin:0}
.dpt-section-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:0;border:0;background:0 0;color:inherit;font:inherit;font-size:12px;font-weight:600;line-height:18px;text-align:left;cursor:pointer}
.dpt-section-toggle:hover{color:var(--dsw-alias-label-primary,inherit)}
.dpt-section-toggle:hover .dpt-section-title{color:var(--dsw-alias-label-primary,inherit)}
.dpt-section-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px;border-radius:4px}
.dpt-section-title{margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,inherit)}
.dpt-caret{flex:0 0 auto;width:0;height:0;border-left:5px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;transform:rotate(90deg);transition:transform .12s ease}
.dpt-section-toggle[aria-expanded=false] .dpt-caret{transform:rotate(0)}
.dpt-section-body{display:grid;gap:8px}
.dpt-source-title{margin:2px 0 0;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-caption,inherit)}
.dpt-group{display:grid;gap:6px}
.dpt-group-title{display:flex;align-items:center;gap:6px;margin:0;font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-secondary,inherit)}
.dpt-group-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:0;border:0;background:0 0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dpt-group-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px;border-radius:4px}
.dpt-group-caret{flex:0 0 auto;width:0;height:0;border-left:4px solid currentColor;border-top:3px solid transparent;border-bottom:3px solid transparent;transform:rotate(90deg);transition:transform .12s ease}
.dpt-group-toggle[aria-expanded=false] .dpt-group-caret{transform:rotate(0)}
.dpt-group-body{display:grid;gap:6px}
.dpt-group-label{overflow-wrap:anywhere}
.dpt-group-count{flex:0 0 auto;min-width:16px;text-align:right;color:var(--dsw-alias-label-caption,inherit);font-weight:400}
.dpt-list{display:grid;gap:0;margin:0;padding:0;list-style:none;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25));border-radius:16px;overflow:hidden}
.dpt-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-top:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25))}
.dpt-row:first-child{border-top:0}
.dpt-row-text{display:grid;gap:2px;min-width:0;flex:1 1 auto}
.dpt-row-name{display:flex;align-items:center;gap:6px;font-weight:500;overflow-wrap:anywhere}
.dpt-row-meta{color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
.dpt-chip{display:inline-flex;align-items:center;flex:0 0 auto;height:18px;padding:0 6px;border-radius:9px;font-size:11px;font-weight:400;line-height:16px;color:var(--dsw-alias-label-secondary,inherit);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12))}
.dpt-state{appearance:none;border:0;border-radius:10px;min-width:44px;height:22px;padding:0 8px;background:0 0;color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:11px;line-height:22px;white-space:nowrap;cursor:pointer}
.dpt-states{display:inline-flex;flex:0 0 auto;align-items:center;gap:2px;padding:2px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25));border-radius:12px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12))}
.dpt-state[aria-checked=true]{background:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-label-primary-foreground,#fff)}
.dpt-state:disabled{cursor:default;opacity:.5}
.dpt-state:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dpt-retry{justify-self:start;display:inline-flex;align-items:center;height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.3));border-radius:8px;color:var(--dsw-alias-label-primary,inherit);background:0 0;font:inherit;font-size:12px;cursor:pointer}
.dpt-retry:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dpt-footnote{margin:0;color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px}
`
