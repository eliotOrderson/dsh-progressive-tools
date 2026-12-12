const CLASSES = {
  root: 'dpt-root',
  header: 'dpt-header',
  title: 'dpt-title',
  description: 'dpt-description',
  error: 'dpt-error',
  help: 'dpt-help',
  section: 'dpt-section',
  sectionTitle: 'dpt-section-title',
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
.dpt-section-title{margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,inherit)}
.dpt-list{display:grid;gap:0;margin:0;padding:0;list-style:none;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25));border-radius:16px;overflow:hidden}
.dpt-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-top:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.25))}
.dpt-row:first-child{border-top:0}
.dpt-row-text{display:grid;gap:2px;min-width:0;flex:1 1 auto}
.dpt-row-name{display:flex;align-items:center;gap:6px;font-weight:500;overflow-wrap:anywhere}
.dpt-row-meta{color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
.dpt-chip{display:inline-flex;align-items:center;flex:0 0 auto;height:18px;padding:0 6px;border-radius:9px;font-size:11px;font-weight:400;line-height:16px;color:var(--dsw-alias-label-secondary,inherit);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12))}
.dpt-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:10px;background:var(--dsw-alias-border-l3,rgba(127,127,127,.4));cursor:pointer}
.dpt-switch[aria-checked=true]{background:var(--dsw-alias-brand-primary,#4d6bfe)}
.dpt-switch:disabled{cursor:default;opacity:.5}
.dpt-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dpt-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground,#fff);transition:transform .12s ease}
.dpt-switch[aria-checked=true] .dpt-switch-thumb{transform:translate(16px)}
.dpt-retry{justify-self:start;display:inline-flex;align-items:center;height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.3));border-radius:8px;color:var(--dsw-alias-label-primary,inherit);background:0 0;font:inherit;font-size:12px;cursor:pointer}
.dpt-retry:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dpt-footnote{margin:0;color:var(--dsw-alias-label-caption,inherit);font-size:12px;line-height:18px}
`
