window.__ModuleLoader__.load({
  id: '@mr.robot/dsh-progressive-tools',
  factory(require) {
    const module = { exports: {} }
    const exports = module.exports
    "use strict";var Pt=Object.create;var Oe=Object.defineProperty;var Gt=Object.getOwnPropertyDescriptor;var zt=Object.getOwnPropertyNames;var Ht=Object.getPrototypeOf,$t=Object.prototype.hasOwnProperty;var Bt=(e,t)=>{for(var o in t)Oe(e,o,{get:t[o],enumerable:!0})},rt=(e,t,o,r)=>{if(t&&typeof t=="object"||typeof t=="function")for(let n of zt(t))!$t.call(e,n)&&n!==o&&Oe(e,n,{get:()=>t[n],enumerable:!(r=Gt(t,n))||r.enumerable});return e};var jt=(e,t,o)=>(o=e!=null?Pt(Ht(e)):{},rt(t||!e||!e.__esModule?Oe(o,"default",{value:e,enumerable:!0}):o,e)),Kt=e=>rt(Oe({},"__esModule",{value:!0}),e);var mo={};Bt(mo,{default:()=>go});module.exports=Kt(mo);var Ye=jt(require("react"),1),{Fragment:C,useEffect:oe,useMemo:z,useRef:H,useState:S}=Ye,a=Ye.createElement,ce="@mr.robot/dsh-progressive-tools",ke="progressiveTools",Qe="plugins.bundle.config",st="progressiveTools",Xe="dsh-progressive-tools/config.css";var it="progressiveToolOverrides",ho=Object.freeze({revision:null,tools:Object.freeze([])});function Wt(e){return e==="enabled"||e==="pending"||e==="disabled"}function Yt(e){let t=new Map;for(let o of e)typeof o.name!="string"||o.name===""||o.name.includes("*")||Wt(o.state)&&t.set(o.name,o.state);return[...t.entries()].sort(([o],[r])=>o.localeCompare(r)).map(([o,r])=>({name:o,state:r}))}function lt(e,t,o){let r=new Map(e.map(n=>[n.name,n.state]));return o===null?r.delete(t):r.set(t,o),Yt([...r].map(([n,l])=>({name:n,state:l})))}function dt(e,t){return e.find(o=>o.name===t)?.state}var qe={title:"Tools",description:"Each tool has three states: enabled stays on the default surface; deferred enters the deferred catalog, where the model finds it with tool_search and can call it directly or through tool_dispatch. The default mode set enables native-call and stable-proxy together; with only stable-proxy enabled, tool_dispatch is the dispatcher-only fallback. Disabled removes the tool from every model-facing path. Saving writes the profile configuration and applies it without restarting the plugin.",enabled:"Enabled ({count})",pending:"Deferred catalog ({count})",disabled:"Disabled ({count})",enabledLabel:"Enabled",pendingLabel:"Deferred",pendingCatalog:"Deferred catalog",pendingCatalogDescription:"Kept out of each request; found and called on demand",disabledLabel:"Disabled",overviewLabel:"Tool state distribution",catalogUnit:"tools",catalogUnitOne:"tool",builtinTools:"DSH built-in",pluginTools:"Plugins",groupFiles:"Files & directories",groupTerminal:"Shell & terminal",groupWeb:"Web",groupTasks:"Tasks & goals",groupAgents:"Agents & collaboration",groupSessions:"Sessions & history",groupWorkflow:"Workflow & automation",groupUi:"Interaction & display",groupTools:"Tools & skills",groupOther:"Other plugins",pluginIde:"IDE Bridge",pluginTaskBoard:"Task Board",pluginWebSearchExtend:"Web Search Extend",pluginSsh:"SSH",pluginGitGraph:"Git Graph",pluginAgentLoom:"Agent Loom",pluginModsearch:"Web & X Search",pluginMcp:"MCP",expandSection:"Expand {section}",collapseSection:"Collapse {section}",loading:"Reading the tool list…",unavailable:"The tool list is unavailable: {reason}",retry:"Retry",fixed:"Fixed",fixedPlugin:"Plugin-fixed",fixedAgentScope:"Agent scope",fixedHint:"Always available: a plugin tool or an agent-scope registration.",fixedPluginHint:"A discovery or dispatch tool of this plugin. It stays available and cannot be disabled.",fixedAgentScopeHint:"Registered in the agent's own scope. The host cannot hide it, so disabling would not keep it out of the model request.",stateEnabled:"Enabled",statePending:"Deferred",stateDisabled:"Disabled",stateLabel:"Set the state of {name}",disableHint:"Disabled hides the tool from the model request, search, and calls.",emptyEnabled:"No tools are enabled.",emptyPending:"No tools are deferred.",emptyDisabled:"No tools are disabled.",summary:"Choose the state of each tool on the surface.",timeout:"The save was not confirmed within {seconds}s. Reload and try again.",refresh:"Reload",autoload:"autoloadMaxTools is on: every tool that is not disabled is directly available, and the state controls have no effect.",searchLabel:"Search tools",searchPlaceholder:"Search tools by name or capability",searchClear:"Clear search",noMatches:"No matching tools.",sessionTabTitle:"Tool selection",sessionTitle:"Tool selection",sessionGuideDescription:"Enable, defer, or disable tools for this session",sessionDescription:"Applies only to this session. Tools without a session choice keep following the global configuration; changes take effect the next time the tool surface is prepared.",sessionOnly:"This session only",sessionReset:"Use global",sessionResetAll:"Reset all to global",sessionCustomized:"Customized in this session: {count}",sessionAllInherited:"Following the global configuration",sessionSaveFailed:"Save failed: {reason}",sessionHiddenChoices:"{count} saved choices refer to tools that are unavailable or fixed in this session.",sessionEmptyEnabled:"No tools are enabled.",sessionEmptyPending:"No tools are deferred.",sessionEmptyDisabled:"No tools are disabled."};var Ve={title:"工具",description:"每个工具有三种状态：已启用直接出现在工具面；按需状态进入按需目录，由模型用 tool_search 发现，可直接调用或经 tool_dispatch 调用。默认模式集合同时启用 native-call 和 stable-proxy；仅启用 stable-proxy 时，tool_dispatch 是仅分发回退。已禁用则模型完全看不到、搜不到、也调不到。保存会写入 profile 配置并立即生效，无需重启插件。",enabled:"已启用（{count}）",pending:"按需目录（{count}）",disabled:"已禁用（{count}）",enabledLabel:"已启用",pendingLabel:"按需",pendingCatalog:"按需目录",pendingCatalogDescription:"不占用每轮请求，模型需要时再发现和调用",disabledLabel:"已禁用",overviewLabel:"工具状态分布",catalogUnit:"个工具",catalogUnitOne:"个工具",builtinTools:"DSH 内置",pluginTools:"插件",groupFiles:"文件与目录",groupTerminal:"命令与终端",groupWeb:"网页与网络",groupTasks:"任务与目标",groupAgents:"协作与子代理",groupSessions:"会话与历史",groupWorkflow:"工作流与自动化",groupUi:"交互与展示",groupTools:"工具与技能",groupOther:"其他插件",pluginIde:"IDE 桥接",pluginTaskBoard:"任务看板",pluginWebSearchExtend:"网页搜索扩展",pluginSsh:"SSH",pluginGitGraph:"Git 图谱",pluginAgentLoom:"Agent Loom",pluginModsearch:"网页与 X 搜索",pluginMcp:"MCP",expandSection:"展开{section}",collapseSection:"收起{section}",loading:"正在读取工具列表…",unavailable:"无法读取工具列表：{reason}",retry:"重试",fixed:"固定",fixedPlugin:"插件固定",fixedAgentScope:"agent 作用域",fixedHint:"始终可用：插件自身工具或 agent 作用域注册的工具。",fixedPluginHint:"本插件的发现或分发工具，始终可用，不能禁用。",fixedAgentScopeHint:"注册在 agent 自身作用域，宿主无法隐藏；禁用不能保证模型看不到它。",stateEnabled:"启用",statePending:"按需",stateDisabled:"禁用",stateLabel:"设置 {name} 的状态",disableHint:"禁用后模型不会看到、搜索到或调用这个工具。",emptyEnabled:"当前没有已启用的工具。",emptyPending:"当前没有按需的工具。",emptyDisabled:"当前没有已禁用的工具。",summary:"选择每个工具在工具面上的状态。",timeout:"保存结果未确认（超过 {seconds} 秒）。请重新读取后再试。",refresh:"重新读取",autoload:"autoloadMaxTools 已开启：除已禁用外的剩余工具都已直接可用，状态开关暂不生效。",searchLabel:"搜索工具",searchPlaceholder:"搜索工具名称或功能",searchClear:"清空搜索",noMatches:"没有匹配的工具。",sessionTabTitle:"工具裁剪",sessionTitle:"工具裁剪",sessionGuideDescription:"按会话启用、设为按需或禁用工具",sessionDescription:"仅影响当前会话。未单独设置的工具继续跟随全局配置；改动会在下一次准备工具面时生效。",sessionOnly:"仅当前会话",sessionReset:"恢复继承",sessionResetAll:"全部恢复继承",sessionCustomized:"本会话已自定义 {count} 项",sessionAllInherited:"全部跟随全局配置",sessionSaveFailed:"保存失败：{reason}",sessionHiddenChoices:"另有 {count} 项已保存的选择对应当前不可用或固定的工具。",sessionEmptyEnabled:"当前没有已启用的工具。",sessionEmptyPending:"当前没有按需的工具。",sessionEmptyDisabled:"当前没有已禁用的工具。"};function re(e){return e!==null&&typeof e=="object"&&typeof e.message=="string"&&e.message!==""?e.message:String(e)}function ct(e,t){return new Promise((o,r)=>{let n=setTimeout(()=>r(new Error(`request timed out after ${t}ms`)),t);e.then(l=>{clearTimeout(n),o(l)},l=>{clearTimeout(n),r(l)})})}function Ze(e,t){return e.length===t.length&&e.every((o,r)=>o===t[r])}async function pe(e,t,o){let r=e.connection,n=r?.rpc;if(n==null||typeof n.call!="function")throw new Error("connection unavailable");let l=await ct(n.call("/api",`${st}/${t}`,{args:o}),15e3);if(!l||l.ok!==!0)throw new Error(l&&l.error&&l.error.message?l.error.message:"request failed");return l.value}async function pt(e){let t=await pe(e,"catalog",{});if(!t||!Array.isArray(t.tools)||!Array.isArray(t.patterns))throw new Error("unexpected catalog response");return t}async function ut(e,t){let o=await pe(e,"sessionCatalog",{sessionId:t});if(!o||!Array.isArray(o.tools)||!Array.isArray(o.overrides)||!o.search)throw new Error("unexpected session catalog response");return o}async function gt(e,t,o,r){let n=await pe(e,"setSessionTool",{sessionId:t,name:o,state:r});if(!n||n.saved!==!0||!Array.isArray(n.overrides))throw new Error("unexpected session tool response");return n}async function mt(e,t){let o=await pe(e,"clearSessionTools",{sessionId:t});if(!o||o.saved!==!0||!Array.isArray(o.overrides))throw new Error("unexpected session reset response");return o}var s={root:"dpt-root",header:"dpt-header",title:"dpt-title",description:"dpt-description",error:"dpt-error",alert:"dpt-alert",help:"dpt-help",section:"dpt-section",sectionHeading:"dpt-section-heading",sectionToggle:"dpt-section-toggle",sectionTitle:"dpt-section-title",sectionCount:"dpt-section-count",sectionBody:"dpt-section-body",caret:"dpt-caret",sourceTitle:"dpt-source-title",group:"dpt-group",groupTitle:"dpt-group-title",groupToggle:"dpt-group-toggle",groupCaret:"dpt-group-caret",groupBody:"dpt-group-body",groupLabel:"dpt-group-label",groupCount:"dpt-group-count",list:"dpt-list",row:"dpt-row",rowText:"dpt-row-text",rowName:"dpt-row-name",rowNameText:"dpt-row-name-text",rowMeta:"dpt-row-meta",chip:"dpt-chip",retry:"dpt-retry",session:"dpt-session",sessionTop:"dpt-session-top",sessionMark:"dpt-session-mark",sessionHeadingText:"dpt-session-heading-text",sessionBar:"dpt-session-bar",sessionSummary:"dpt-session-summary",sessionSummaryText:"dpt-session-summary-text",sessionSummaryDot:"dpt-session-summary-dot",search:"dpt-search",searchField:"dpt-search-field",searchIcon:"dpt-search-icon",searchClear:"dpt-search-clear",searchEmpty:"dpt-search-empty",tabIcon:"dpt-tab-icon",reset:"dpt-reset",resetAll:"dpt-reset-all",overview:"dpt-overview",overviewLegend:"dpt-overview-legend",overviewItem:"dpt-overview-item",overviewCount:"dpt-overview-count",overviewTrack:"dpt-overview-track",catalog:"dpt-catalog",catalogHeading:"dpt-catalog-heading",catalogToggle:"dpt-catalog-toggle",catalogMark:"dpt-catalog-mark",catalogCopy:"dpt-catalog-copy",catalogTitle:"dpt-catalog-title",catalogDescription:"dpt-catalog-description",catalogCount:"dpt-catalog-count",catalogNumber:"dpt-catalog-number",catalogUnit:"dpt-catalog-unit",catalogChevron:"dpt-catalog-chevron",catalogRuler:"dpt-catalog-ruler",catalogRulerGroup:"dpt-catalog-ruler-group",catalogRulerTick:"dpt-catalog-ruler-tick",catalogBody:"dpt-catalog-body"};function ue({size:e=13,className:t}={}){return a("svg",{width:e,height:e,viewBox:"0 0 16 16",fill:"none",stroke:"currentColor",strokeWidth:1.6,strokeLinecap:"round",strokeLinejoin:"round",className:t,"aria-hidden":!0,focusable:!1},a("path",{d:"M6 3.5 10.5 8 6 12.5"}))}function Me({size:e=14,className:t}={}){return a("svg",{width:e,height:e,viewBox:"0 0 16 16",fill:"none",stroke:"currentColor",strokeWidth:1.5,strokeLinecap:"round",strokeLinejoin:"round",className:t,"aria-hidden":!0,focusable:!1},a("circle",{cx:6.8,cy:6.8,r:4.2}),a("path",{d:"m10.1 10.1 3.4 3.4"}))}function Fe({size:e=12,className:t}={}){return a("svg",{width:e,height:e,viewBox:"0 0 16 16",fill:"none",stroke:"currentColor",strokeWidth:1.6,strokeLinecap:"round",className:t,"aria-hidden":!0,focusable:!1},a("path",{d:"m4 4 8 8M12 4l-8 8"}))}function ft({size:e=18,className:t}={}){return a("svg",{width:e,height:e,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.6,strokeLinecap:"round",strokeLinejoin:"round",className:t,"aria-hidden":!0,focusable:!1},a("path",{d:"m12 3 8 4.5-8 4.5-8-4.5L12 3Z"}),a("path",{d:"m4 12 8 4.5 8-4.5"}),a("path",{d:"m4 16.5 8 4.5 8-4.5"}))}function Ee({id:e,label:t,description:o,count:r,unitLabel:n,segments:l,expanded:g,toggleLabel:p,onToggle:u,body:d,locked:m=!1}){let c=`${e}-description`,x=l.filter(F=>F>0).map((F,b)=>a("span",{key:b,className:s.catalogRulerGroup,style:{flexGrow:F}},Array.from({length:F},(w,U)=>a("i",{key:U,className:s.catalogRulerTick}))));return a("section",{className:s.catalog},a("h4",{className:s.catalogHeading},a("button",{type:"button",className:s.catalogToggle,"aria-expanded":g,...g?{"aria-controls":e}:{},"aria-label":p,"aria-describedby":c,...m?{disabled:!0}:{},onClick:u},a("span",{className:s.catalogMark,"aria-hidden":!0},a(ft,{size:18})),a("span",{className:s.catalogCopy},a("span",{className:s.catalogTitle},t),a("span",{id:c,className:s.catalogDescription},o)),a("span",{className:s.catalogCount},a("span",{className:s.catalogNumber},String(r)),a("span",{className:s.catalogUnit},n)),a("span",{className:s.catalogChevron,"aria-hidden":!0},a(ue)),a("span",{className:s.catalogRuler,"aria-hidden":!0},x))),g?a("div",{id:e,className:s.catalogBody},d):null)}var ge=[["enabled","stateEnabled"],["pending","statePending"],["disabled","stateDisabled"]];function Je({name:e,state:t,disabled:o,label:r,hint:n,t:l,onChange:g}){let p=ge.findIndex(([d])=>d===t);function u(d){let m;if(d.key==="ArrowRight"||d.key==="ArrowDown")m=1;else if(d.key==="ArrowLeft"||d.key==="ArrowUp")m=-1;else if(d.key==="Home")m=-p;else if(d.key==="End")m=ge.length-1-p;else return;d.preventDefault();let c=(p+m+ge.length)%ge.length,[x]=ge[c];x!==t&&g(x),d.currentTarget?.parentElement?.querySelector?.(`[data-state="${x}"]`)?.focus?.()}return a("div",{className:"dpt-states",role:"radiogroup","aria-label":r,"data-tool":e,title:n},ge.map(([d,m])=>a("button",{key:d,type:"button",role:"radio","aria-checked":t===d,"aria-label":`${r}: ${l(m)}`,className:"dpt-state","data-state":d,tabIndex:t===d?0:-1,disabled:o,onClick:()=>{t!==d&&g(d)},onKeyDown:u},l(m))))}function se({id:e,title:t,count:o,expanded:r,toggleLabel:n,onToggle:l,rows:g,locked:p=!1}){return a("section",{className:s.group},a("h6",{className:s.groupTitle},a("button",{type:"button",className:s.groupToggle,"aria-expanded":r,...r?{"aria-controls":e}:{},"aria-label":n,...p?{disabled:!0}:{},onClick:l},a(ue,{className:s.groupCaret}),a("span",{className:s.groupLabel},t)," ",a("span",{className:s.groupCount},String(o)))),r?a("div",{id:e,className:s.groupBody},g):null)}var et=["enabled","pending","disabled"];function Ce({counts:e,t}){let o=Object.fromEntries(et.map(n=>[n,Math.max(0,Number(e[n]??0))])),r={enabled:t("enabledLabel"),pending:t("pendingLabel"),disabled:t("disabledLabel")};return a("div",{className:s.overview,role:"group","aria-label":t("overviewLabel")},a("div",{className:s.overviewLegend},et.map(n=>a("span",{key:n,className:s.overviewItem,"data-state":n},a("i",{"aria-hidden":!0}),r[n]," ",a("span",{className:s.overviewCount},String(o[n]))))),a("div",{className:s.overviewTrack,"aria-hidden":!0},et.filter(n=>o[n]>0).map(n=>a("span",{key:n,"data-state":n,style:{flexGrow:o[n],flexBasis:0}}))))}function Qt(e,t){return e.fixedReason==="plugin"?t("fixedPlugin"):e.fixedReason==="agent-scope"?t("fixedAgentScope"):t("fixed")}function Xt(e,t){return e.fixedReason==="plugin"?t("fixedPluginHint"):e.fixedReason==="agent-scope"?t("fixedAgentScopeHint"):t("fixedHint")}function _e({tool:e,state:t,busy:o,t:r,onState:n,autoload:l,onReset:g}){let p=typeof e.description=="string"?e.description:"";return a("li",{className:s.row},a("span",{className:s.rowText},a("span",{className:s.rowName},a("span",{className:s.rowNameText},e.name),e.fixed?a("span",{className:s.chip,"data-kind":"fixed"},Qt(e,r)):null,!e.fixed&&e.override!==null&&e.override!==void 0?a("span",{className:s.chip,"data-kind":"session"},r("sessionOnly")):null),p===""?null:a("span",{className:s.rowMeta,title:p},p),!e.fixed&&g!==void 0&&e.override!==null&&e.override!==void 0?a("button",{type:"button",className:s.reset,"aria-label":`${r("sessionReset")} (${e.name})`,disabled:o,onClick:()=>g(e)},r("sessionReset")):null),a(Je,{name:e.name,state:t,disabled:o||e.fixed||l===!0,label:r("stateLabel",{name:e.name}),hint:e.fixed?Xt(e,r):r("disableHint"),t:r,onChange:u=>n(e,u)}))}function ie({id:e,label:t,count:o,tone:r,expanded:n,toggleLabel:l,onToggle:g,body:p,headingLevel:u=4,locked:d=!1}){return a("section",{className:s.section,...r===void 0?{}:{"data-tone":r}},a(`h${u}`,{className:s.sectionHeading},a("button",{type:"button",className:s.sectionToggle,"aria-expanded":n,...n?{"aria-controls":e}:{},"aria-label":l,...d?{disabled:!0}:{},onClick:g},a(ue,{className:s.caret}),a("span",{className:s.sectionTitle},t)," ",a("span",{className:s.sectionCount},String(o)))),n?a("div",{id:e,className:s.sectionBody},p):null)}function me(e,t){let o=new Map(t.map(g=>[g.id,g])),r=new Map,n=new Map;for(let g of e){let p=o.get(g.group),u=p?.kind??"plugin",d=u==="builtin"?r:n,m=p?.id??"plugin:other",c=d.get(m);c===void 0&&(c={id:m,kind:u,label:p?.label??null,labelKey:p?.labelKey??null,tools:[]},d.set(m,c)),c.tools.push(g)}let l=g=>{let p=g==="builtin"?r:n,u=t.filter(c=>c.kind===g).map(c=>p.get(c.id)).filter(c=>c!==void 0),d=new Set(u.map(c=>c.id)),m=[...p.values()].filter(c=>!d.has(c.id));return[...u,...m]};return{builtin:l("builtin"),plugins:l("plugin")}}function qt(e){let t=e.replace(/[|\\{}()[\]^$+?.]/g,String.raw`\$&`);return new RegExp(`^${t.replaceAll("*",".*")}$`,"i")}function Ue(e,t){return t.some(o=>qt(o).test(e))}function tt(e,t,o,r){let n=new Set;for(let l of e)!l.fixed&&r.has(l.name)||(l.fixed||o&&l.autoloadable!==!1||Ue(l.name,t))&&n.add(l.name);return n}function bt(e,t,o,r,n,l){let g=e.find(m=>m.name===n);if(g===void 0||g.fixed)return{visible:[...t],disabled:[...o]};let p=new Set(o);l==="disabled"?p.add(n):p.delete(n);let u=tt(e,t,r,p);l==="enabled"?u.add(n):u.delete(n);let d=[];for(let m of t)e.filter(x=>!x.fixed&&Ue(x.name,[m])).every(x=>u.has(x.name))&&d.push(m);for(let m of e)m.fixed||!u.has(m.name)||Ue(m.name,d)||d.push(m.name);return{visible:d,disabled:[...p].sort()}}function Pe(e){let t=new Map;for(let n of e.tools)t.set(n.name,{...n,parameters:{}});let o=new Map,r=new Map;for(let n of e.groups){let l=n.tools.flatMap(g=>{let p=t.get(g);return p===void 0?[]:[p]});o.set(n.id,{...n,tools:l});for(let g of l)r.set(g.name,n.id)}return{tools:t,groups:o,toolToGroup:r,totalEstimatedTokens:e.totalEstimatedTokens}}var ht={打开:"open navigate",网页:"page url web",页面:"page",点击:"click",按钮:"button",截屏:"screenshot",截个屏:"screenshot",截图:"screenshot",输入框:"input",打字:"type",标签页:"tab tabs",标签:"tab tab",窗口:"window",调大:"resize",读取:"read",文件:"file files",内容:"content",新建:"create new",文件夹:"directory folder dir",搜索:"search",文件名:"filename files",看看:"check status",状态:"status",提交:"commit commits",代码:"code",跑一下:"run",运行:"run",测试:"test tests",查看:"list view",任务:"task tasks",看板:"board boards",评论:"comment comments",移到:"move",待审核:"review",文档:"document documents",转成:"convert",图片:"image images",网络:"web",等待:"wait",等一下:"wait",对方:"agent agents",回复:"reply replies",列出:"list",未关闭:"open",问题:"issue issues",数据库:"database",schedule:"calendar event",appointment:"event",meeting:"event",call:"event",deck:"slides presentation",presentation:"slides",spreadsheet:"sheets",inbox:"mail",email:"mail",folder:"directory",screenshot:"image",website:"page",navigate:"open"};var Vt=/[\p{L}\p{N}]+/gu;function L(e){return e.replace(/([a-z\d])([A-Z])/g,"$1 $2").replaceAll("_"," ").replaceAll("-"," ").toLocaleLowerCase("en-US").match(Vt)?.join(" ")??""}var Zt=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;function fe(e){let t=L(e);if(t==="")return[];let o=[];for(let r of t.split(" ")){o.push(r);for(let n of r.match(Zt)??[])for(let l=0;l+1<n.length;l+=1){let g=n.slice(l,l+2);g!==r&&o.push(g)}}return o}var Jt=new Set(["a","an","the","to","of","in","on","for","with","and","or","is","are","do","does","my","me","i","it","this","that","at","by","from","into","onto","as","be","can","should","need","want","please","some","how","what","which","where","when","why","who","whom","whose","you","your","yours","we","our","ours","us","they","them","their","theirs","he","him","his","she","her","hers"]);function xt(e){return[...new Set(fe(e))].filter(t=>!Jt.has(t))}var eo=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;function yt(e){let t=[],o=` ${e} `;for(let[r,n]of Object.entries(ht))(eo.test(r)?e.includes(r):o.includes(` ${r} `))&&t.push(...fe(n));return t}function vt(e,t){if(t==="")return!1;let o=` ${e} `;return o.includes(` ${t} `)?!0:o.includes(` ${t}s `)||o.includes(` ${t}es `)}var to=/^[A-Za-z][A-Za-z0-9]*(?:[_.-][A-Za-z0-9]+)+$/;function Ge(e){return to.test(e.trim())}var ot=new Set(["us","it","me"]),oo=/[a-z][A-Z]/;function ze(e){return e.trim().replace(/^[^\p{L}\p{N}]+/u,"").replace(/[^\p{L}\p{N}]+$/u,"")}function He(e,t){let o=ze(e),r=o.replace(/[^\p{L}\p{N}\s]+/gu,"_");return Ge(o)||Ge(r)||oo.test(o)?!0:ot.has(t)&&o.length>1&&o===o.toUpperCase()&&/[A-Z]/.test(o)}function no(e,t){let o=ze(t).toLowerCase(),r=L(t);if(r==="")return!1;for(let n of e.tools.keys())if(n.toLowerCase()===o||L(n).includes(r))return!0;for(let n of e.groups.values())if(n.id.toLowerCase()===o||n.aliases.some(l=>l.toLowerCase()===o)||L(n.id)===r||n.aliases.some(l=>L(l)===r))return!0;return!1}function ao(e,t){return Ge(t)&&!no(e,t)}function ro(e,t){let o=e[0];if(o===void 0)return[];let r=o.score*.15;return e.filter((n,l)=>l===0||n.score>=r?!0:fe(n.tool.name).some(g=>t.includes(g)))}function so(e,t){return e.reduce((o,r)=>o+(r===t?1:0),0)}function $e(e,t){return e.estimatedTokens-t.estimatedTokens||e.name.localeCompare(t.name)}function io(e,t,o,r){let n=[...e.tools.values()].sort($e),l=ze(t).toLowerCase(),g=n.filter(c=>c.name.toLowerCase()===l);if(g.length>0)return g.slice(0,r).map(c=>be(e,c,160));let p=[...e.groups.values()].filter(c=>c.id.toLowerCase()!==l&&!c.aliases.some(x=>x.toLowerCase()===l)?!1:!c.automatic||He(t,o)).flatMap(c=>c.tools).sort($e);if(p.length>0)return p.slice(0,r).map(c=>be(e,c,100));let u=n.filter(c=>L(c.name)===o);if(u.length>0)return u.slice(0,r).map(c=>be(e,c,160));let d=[...e.groups.values()].filter(c=>L(c.id)!==o&&!c.aliases.some(x=>L(x)===o)?!1:!c.automatic||He(t,o)).flatMap(c=>c.tools).sort($e);if(d.length>0)return d.slice(0,r).map(c=>be(e,c,100));if(!He(t,o))return[];let m=`${o} `;return n.filter(c=>L(c.name).startsWith(m)).slice(0,r).map(c=>be(e,c,120))}function be(e,t,o){let r=e.toolToGroup.get(t.name)??t.name;return{name:t.name,description:t.description,parameters:t.parameters,group:r,score:Math.round(o*100)/100,estimatedTokens:t.estimatedTokens,groupTools:[...e.groups.get(r)?.tools??[t]].sort($e).map(n=>n.name)}}function Be(e,t,o){let r=L(t);if(r==="")return[];if(ao(e,t))return[];let n=xt(t),l=[...new Set([...n,...yt(r)])];if(l.length===0||ot.has(r))return io(e,t,r,o);let g=[...e.tools.values()].map(b=>({tool:b,group:e.groups.get(e.toolToGroup.get(b.name)??""),text:"",tokens:[]}));for(let b of g){let w=b.group===void 0?"":`${b.group.id} ${b.group.description} ${b.group.aliases.join(" ")}`;b.text=L(`${b.tool.searchText} ${w}`),b.tokens=fe(b.text)}let p=g.length===0?1:g.reduce((b,w)=>b+w.tokens.length,0)/g.length,u=1.2,d=.75,m=new Map;for(let b of l){let w=0;for(let U of g)U.tokens.includes(b)&&(w+=1);m.set(b,w)}let c=g.map(({tool:b,group:w,text:U,tokens:le})=>{let O=0,R=L(b.name);R===r?O+=160:R.includes(r)&&(O+=48),U.includes(r)&&(O+=20),[w?.id??"",...w?.aliases??[]].map(L).filter(P=>P!=="").some(P=>vt(r,P))&&(O+=40);for(let P of l){let J=so(le,P);if(J===0)continue;let xe=Math.log(1+(g.length-(m.get(P)??0)+.5)/((m.get(P)??0)+.5)),de=J+u*(1-d+d*le.length/p);O+=xe*(J*(u+1))/de*10,fe(b.name).includes(P)&&(O+=18)}return{tool:b,score:O,group:e.toolToGroup.get(b.name)??b.name}}).filter(b=>b.score>0).sort((b,w)=>w.score-b.score||b.tool.estimatedTokens-w.tool.estimatedTokens||b.tool.name.localeCompare(w.tool.name)),x=c.find(b=>L(b.tool.name)===r);return(x!==void 0?[x]:ro(c,n).slice(0,o)).map(({tool:b,score:w})=>be(e,b,w))}function wt(e,t){return Number(t.fixed)-Number(e.fixed)||e.name.localeCompare(t.name)}function St(e,t,o){if(e===null)return{visible:new Set,disabledSet:new Set,active:[],disabledTools:[],pending:[],pendingGroups:{builtin:[],plugins:[]}};let r=new Set(o??[]),n=t===null||o===null?new Set(e.tools.filter(u=>u.fixed||u.enabled).map(u=>u.name)):tt(e.tools,t,e.autoload===!0,r),l=e.tools.filter(u=>n.has(u.name)).sort(wt),g=e.tools.filter(u=>!u.fixed&&r.has(u.name)),p=e.tools.filter(u=>!n.has(u.name)&&!r.has(u.name)).sort(wt);return{visible:n,disabledSet:r,active:l,disabledTools:g,pending:p,pendingGroups:me(p,e.groups??[])}}async function Tt(e){let{alive:t,loadCatalog:o,saveTools:r,updated:n,onCatalog:l,onPatterns:g,onDisabled:p}=e,u=null;Promise.resolve().then(()=>r(n)).then(m=>{u={ok:!0,result:m}},m=>{u={ok:!1,problem:m}});let d=Date.now()+12e3;for(;;){if(!t.current)return{settled:!1};if(u!==null&&u.ok){let c=u.result;return c&&Array.isArray(c.patterns)&&g(c.patterns),c&&Array.isArray(c.disabled)&&p(c.disabled),{settled:!0,saved:!0}}let m=null;try{m=await o()}catch{}if(!t.current)return{settled:!1};if(m!==null){l(m);let c=Array.isArray(m.disabled)?m.disabled:[];if(Ze(m.patterns,n.visible)&&Ze(c,n.disabled))return{settled:!0,saved:!0};if(u!==null){if(u.ok){let x=u.result;return x&&Array.isArray(x.patterns)&&g(x.patterns),x&&Array.isArray(x.disabled)&&p(x.disabled),{settled:!0,saved:!0}}return{settled:!0,saved:!1,outcome:u}}}if(Date.now()>=d)return{settled:!0,saved:!1,outcome:u};await new Promise(c=>setTimeout(c,250))}}function kt(e){let{view:t,loadCatalog:o,saveTools:r,t:n}=e,[l,g]=S(null),[p,u]=S(null),[d,m]=S(null),[c,x]=S(""),[F,b]=S(!1),[w,U]=S(!0),[le,O]=S(0),[R,Z]=S(""),[P,J]=S({enabled:!0,pending:!1,disabled:!0}),[xe,de]=S({}),T=H(!0),G=H(!1),k=H(null);oe(()=>(T.current=!0,()=>{T.current=!1}),[]),oe(()=>{let f=!1;return U(!0),Z(""),o().then(y=>{f||(m(y),x(""),G.current||(g([...y.patterns]),u(Array.isArray(y.disabled)?[...y.disabled]:[])))}).catch(y=>{f||x(n("unavailable",{reason:re(y)}))}).finally(()=>{f||U(!1)}),()=>{f=!0}},[o,le]);let ne=z(()=>l??[],[l]),Ne=z(()=>new Set(p??[]),[p]),E=z(()=>St(d,l,p),[d,l,p]),I=z(()=>d===null||d.search===void 0?null:Pe(d.search),[d]),K=z(()=>{let f=R.trim();if(I===null||f==="")return null;let y=Be(I,f,Number.MAX_SAFE_INTEGER);return{names:new Set(y.map(_=>_.name)),rank:new Map(y.map((_,D)=>[_.name,D]))}},[I,R]),N=I!==null&&R.trim()!=="",ye=z(()=>{if(K===null)return E;let f=D=>D.filter(A=>K.names.has(A.name)),y=(D,A)=>(K.rank.get(D.name)??Number.MAX_SAFE_INTEGER)-(K.rank.get(A.name)??Number.MAX_SAFE_INTEGER)||D.name.localeCompare(A.name),_=f(E.pending).sort(y);return{...E,active:f(E.active).sort(y),disabledTools:f(E.disabledTools).sort(y),pending:_,pendingGroups:me(_,d.groups??[])}},[E,K,d]),{visible:Ae,active:W,disabledTools:Y,pending:ee,pendingGroups:Q}=ye;function M(f){N||J(y=>({...y,[f]:!y[f]}))}function ve(f){N||de(y=>({...y,[f]:!y[f]}))}function $(f){return N||P[f]}function te(f){return f.kind==="builtin"?`dpt-group-${f.id.replace("builtin:","")}`:`dpt-group-${f.id.replaceAll(":","-")}`}function X(f,y,_,D){let A=N||xe[f]===!0;return{id:y,title:_,count:D.tools.length,expanded:A,toggleLabel:A?n("collapseSection",{section:_}):n("expandSection",{section:_}),onToggle:()=>ve(f),locked:N,rows:B(D.tools)}}async function ae(f,y){if(F||d===null||l===null||p===null)return;let _=bt(d.tools,ne,p,d.autoload===!0,f.name,y),D={patterns:ne,disabled:[...p]};G.current=!0,g(_.visible),u(_.disabled),b(!0),x("");let A=await Tt({alive:T,loadCatalog:o,saveTools:r,updated:_,onCatalog:m,onPatterns:g,onDisabled:u});A.settled&&(A.saved||(g(D.patterns),u(D.disabled),x(A.outcome!==null&&!A.outcome.ok?re(A.outcome.problem):n("timeout",{seconds:"12"}))),b(!1))}if(t==="summary")return a("p",{className:s.description},n("summary"));function B(f){return a("ul",{className:s.list},f.map(y=>a(_e,{key:y.name,tool:y,t:n,busy:F,autoload:d.autoload===!0,state:Ne.has(y.name)?"disabled":Ae.has(y.name)?"enabled":"pending",onState:ae})))}let je=W.length===0?a("p",{className:s.help},n("emptyEnabled")):B(W),Le=n("enabledLabel"),we=n("disabledLabel"),Re=n("enabled",{count:String(W.length)}),q=n("pending",{count:String(ee.length)}),Se=ee.length===0?a("p",{className:s.help},n("emptyPending")):a(C,null,Q.builtin.length===0?null:a(C,null,a("h5",{className:s.sourceTitle},n("builtinTools")),Q.builtin.map(f=>{let y=n(f.labelKey);return a(se,{key:f.id,...X(f.id,te(f),y,f)})})),Q.plugins.length===0?null:a(C,null,a("h5",{className:s.sourceTitle},n("pluginTools")),Q.plugins.map(f=>{let y=f.labelKey!==null?n(f.labelKey):f.label===null?n("groupOther"):f.label;return a(se,{key:f.id,...X(f.id,te(f),y,f)})}))),Te=n("disabled",{count:String(Y.length)}),Ke=Y.length===0?a("p",{className:s.help},n("emptyDisabled")):B(Y),We=a(ie,{id:"dpt-disabled-tools",label:we,count:Y.length,tone:"disabled",expanded:$("disabled"),toggleLabel:$("disabled")?n("collapseSection",{section:Te}):n("expandSection",{section:Te}),onToggle:()=>M("disabled"),body:Ke,headingLevel:5,locked:N}),Ie=ee.length===1?n("catalogUnitOne"):n("catalogUnit"),De=[...Q.builtin,...Q.plugins].map(f=>f.tools.length);return a("section",{className:s.root},a("header",{className:s.header},a("h3",{className:s.title},n("title")),a("p",{className:s.description},n("description")),d!==null&&d.autoload===!0?a("p",{className:s.help,role:"status"},n("autoload")):null),c===""?null:a(C,null,a("p",{className:s.error,role:"alert"},c),a("button",{type:"button",className:s.retry,onClick:()=>{x(""),O(f=>f+1)}},n("refresh"))),d!==null?null:w?a("p",{className:s.help,role:"status"},n("loading")):a("button",{type:"button",className:s.retry,onClick:()=>{x(""),O(f=>f+1)}},n("retry")),d===null?null:a(C,null,I===null?null:a("div",{className:s.sessionBar},a("div",{className:s.searchField},a(Me,{className:s.searchIcon}),a("input",{className:s.search,type:"search",value:R,"aria-label":n("searchLabel"),placeholder:n("searchPlaceholder"),autoComplete:"off",spellCheck:!1,disabled:w,ref:k,onChange:f=>Z(f.target.value)}),R===""?null:a("button",{type:"button",className:s.searchClear,"aria-label":n("searchClear"),onClick:()=>{Z(""),k.current?.focus()}},a(Fe)))),a(Ce,{counts:{enabled:W.length,pending:ee.length,disabled:Y.length},t:n}),N&&W.length+ee.length+Y.length===0?a("p",{className:s.searchEmpty},n("noMatches")):a(C,null,a(ie,{id:"dpt-enabled-tools",label:Le,count:W.length,tone:"enabled",expanded:$("enabled"),toggleLabel:$("enabled")?n("collapseSection",{section:Re}):n("expandSection",{section:Re}),onToggle:()=>M("enabled"),body:je,locked:N}),a(Ee,{id:"dpt-pending-tools",label:n("pendingCatalog"),description:n("pendingCatalogDescription"),count:ee.length,unitLabel:Ie,segments:De,expanded:$("pending"),toggleLabel:$("pending")?n("collapseSection",{section:q}):n("expandSection",{section:q}),onToggle:()=>M("pending"),body:a(C,null,Se,We),locked:N}))))}var Et=`.dpt-root {
      --dpt-number-font: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
      --dpt-accent: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #4d6bfe));
      --dpt-serif: var(--dsw-font-family-serif, 'Noto Serif SC', 'Noto Serif CJK SC', 'Songti SC', 'STSong', Georgia, serif);
      display: grid;
      /* Keep rows at content height so a bounded session pane cannot compress them. */
      grid-auto-rows: max-content;
      gap: 12px;
      color: var(--dsw-alias-label-primary, inherit);
      font-size: 13px;
      line-height: 20px;
    }

    .dpt-header {
      display: grid;
      gap: 4px;
    }

    .dpt-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      line-height: 26px;
      letter-spacing: -.01em;
    }

    .dpt-description {
      margin: 0;
      color: var(--dsw-alias-label-secondary, inherit);
      font-size: 12px;
      line-height: 19px;
    }

    .dpt-help {
      margin: 0;
      color: var(--dsw-alias-label-caption, inherit);
      font-size: 12px;
      line-height: 18px;
    }

    .dpt-error {
      margin: 0;
      padding: 8px 10px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d63e3e) 8%, transparent);
      color: var(--dsw-alias-state-error-primary, #d63e3e);
      font-size: 12px;
      line-height: 18px;
    }

    .dpt-alert {
      display: grid;
      gap: 8px;
    }

    .dpt-section {
      display: grid;
      gap: 8px;
    }

    /* The disclosure controls and rows all end at the pane inset, with the
       pointer surface spilling back into the page padding. */
    .dpt-section-heading {
      margin: 0 -8px;
    }

    .dpt-section-toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      box-sizing: border-box;
      width: 100%;
      padding: 6px 8px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--dsw-alias-label-secondary, inherit);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      line-height: 18px;
      text-align: left;
      cursor: pointer;
      transition: background .12s ease, color .12s ease;
    }

    .dpt-section-title {
      min-width: 0;
      margin: 0;
      font-size: 12px;
      font-weight: 600;
      line-height: 18px;
      font-variant-numeric: tabular-nums;
    }

    .dpt-section-count {
      flex: 0 0 auto;
      min-width: 24px;
      margin-left: auto;
      padding-left: 12px;
      color: var(--dsw-alias-label-tertiary, inherit);
      font-family: var(--dpt-number-font);
      font-size: 11px;
      font-weight: 500;
      line-height: 18px;
      text-align: right;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0;
    }

    .dpt-section[data-tone='enabled'] .dpt-section-toggle {
      color: var(--dsw-alias-label-primary, inherit);
    }

    .dpt-section[data-tone='disabled'] .dpt-section-toggle {
      color: var(--dsw-alias-label-tertiary, inherit);
    }

    .dpt-caret {
      flex: none;
      width: 13px;
      height: 13px;
      color: var(--dsw-alias-label-caption, inherit);
      transform: rotate(90deg);
      transition: transform .18s ease;
    }

    .dpt-section-toggle[aria-expanded='false'] .dpt-caret {
      transform: rotate(0);
    }

    .dpt-section-body {
      display: grid;
      gap: 4px;
    }

    .dpt-source-title {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 10px 0 0;
      padding-left: 18px;
      color: var(--dsw-alias-label-caption, inherit);
      font-size: 11px;
      font-weight: 600;
      line-height: 16px;
      letter-spacing: 0;
      text-transform: none;
    }

    .dpt-source-title::after {
      content: '';
      flex: 1 1 auto;
      height: 1px;
      background: var(--dsw-alias-border-l1, rgba(127, 127, 127, .16));
    }

    .dpt-group {
      display: grid;
      gap: 2px;
    }

    .dpt-group-title {
      display: block;
      margin: 0 -8px;
      color: var(--dsw-alias-label-secondary, inherit);
      font-size: 12px;
      font-weight: 500;
      line-height: 18px;
    }

    .dpt-group-toggle {
      display: flex;
      align-items: center;
      gap: 0;
      box-sizing: border-box;
      width: 100%;
      padding: 6px 8px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background .12s ease, color .12s ease;
    }

    .dpt-group-label {
      overflow-wrap: anywhere;
    }

    .dpt-group-count {
      flex: 0 0 auto;
      margin-left: auto;
      padding-left: 12px;
      color: var(--dsw-alias-label-tertiary, inherit);
      font-family: var(--dpt-number-font);
      font-size: 10.5px;
      font-weight: 500;
      line-height: 16px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .dpt-group-caret {
      flex: none;
      width: 13px;
      height: 13px;
      margin-right: 5px;
      color: var(--dsw-alias-label-caption, inherit);
      transform: rotate(90deg);
      transition: transform .18s ease;
    }

    .dpt-group-toggle[aria-expanded='false'] .dpt-group-caret {
      transform: rotate(0);
    }

    .dpt-group-body {
      display: grid;
      gap: 2px;
    }

    .dpt-section-toggle:focus-visible,
    .dpt-group-toggle:focus-visible {
      outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
      outline-offset: 1px;
    }

    .dpt-section-toggle:disabled,
    .dpt-group-toggle:disabled,
    .dpt-catalog-toggle:disabled {
      cursor: default;
    }

    @media (hover: hover) {
      .dpt-section-toggle:not(:disabled):hover,
      .dpt-group-toggle:not(:disabled):hover {
        background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .08));
        color: var(--dsw-alias-label-primary, inherit);
      }
    }

    .dpt-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0 -8px;
      padding: 0;
      list-style: none;
      border: 0;
      border-radius: 0;
      overflow: visible;
    }

    .dpt-row {
      display: flex;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 12px;
      padding: 10px 8px 10px 26px;
      border: 0;
      border-radius: var(--dsw-radius-md, 12px);
      background: transparent;
      transition: background .12s ease;
    }

    .dpt-row-text {
      display: grid;
      gap: 3px;
      flex: 1 1 210px;
      min-width: 0;
    }

    .dpt-row-name {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      overflow-wrap: anywhere;
      font-size: 13px;
      font-weight: 600;
      line-height: 19px;
    }

    .dpt-row-name-text {
      min-width: 0;
      overflow-wrap: anywhere;
      letter-spacing: -.005em;
    }

    .dpt-row-meta {
      display: -webkit-box;
      overflow: hidden;
      color: var(--dsw-alias-label-tertiary, inherit);
      font-size: 12px;
      line-height: 18px;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }

    .dpt-section[data-tone='disabled'] .dpt-row-meta {
      display: none;
    }

    .dpt-chip {
      display: inline-flex;
      align-items: center;
      flex: none;
      gap: 4px;
      height: auto;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--dsw-alias-label-secondary, inherit);
      font-size: 10.5px;
      font-weight: 500;
      line-height: 16px;
    }

    .dpt-chip::before {
      content: '';
      flex: none;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: currentColor;
    }

    .dpt-chip[data-kind='fixed'] {
      border: 0;
      background: transparent;
      color: var(--dsw-alias-label-secondary, inherit);
    }

    .dpt-chip[data-kind='session'] {
      border: 0;
      background: transparent;
      color: var(--dsw-alias-state-business-primary, #4d6bfe);
    }

    .dpt-states {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      flex: 0 0 auto;
      gap: 1px;
      box-sizing: border-box;
      margin-left: auto;
      padding: 2px;
      border: 0;
      border-radius: 9px;
      background: color-mix(in srgb, var(--dsw-alias-label-primary, #888) 6%, transparent);
      box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--dsw-alias-label-primary, #888) 8%, transparent);
    }

    .dpt-state {
      appearance: none;
      min-width: 40px;
      height: 22px;
      padding: 0 7px;
      border: 0;
      border-radius: 7px;
      background: transparent;
      color: var(--dsw-alias-label-secondary, inherit);
      font: inherit;
      font-size: 11px;
      line-height: 22px;
      white-space: nowrap;
      cursor: pointer;
      transition: background .12s ease, color .12s ease, box-shadow .12s ease;
    }

    .dpt-state[aria-checked='true'] {
      background: var(--dsw-alias-bg-layer-1, transparent);
      color: var(--dsw-alias-label-primary, inherit);
      box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--dsw-alias-label-primary, #888) 9%, transparent), 0 1px 2px rgba(0, 0, 0, .12);
      font-weight: 500;
    }

    body[data-ds-dark-theme] .dpt-state[aria-checked='true'] {
      box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--dsw-alias-label-primary, #888) 10%, transparent), 0 1px 2px rgba(0, 0, 0, .3);
    }

    .dpt-state:disabled {
      cursor: default;
      opacity: .45;
    }

    .dpt-state:focus-visible {
      outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
      outline-offset: 1px;
    }

    @media (hover: hover) {
      .dpt-row:hover {
        background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .08));
      }

      .dpt-state:not([aria-checked='true']):not(:disabled):hover {
        background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .08));
        color: var(--dsw-alias-label-primary, inherit);
      }
    }

    .dpt-retry {
      appearance: none;
      justify-self: start;
      display: inline-flex;
      align-items: center;
      height: 28px;
      padding: 0 10px;
      border: .5px solid var(--dsw-alias-border-l4, rgba(127, 127, 127, .3));
      border-radius: 8px;
      background: transparent;
      color: var(--dsw-alias-label-primary, inherit);
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }

    .dpt-retry:hover {
      background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .08));
    }

    .dpt-retry:focus-visible {
      outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
      outline-offset: 2px;
    }

    .dpt-session {
      flex: 1 1 auto;
      height: 100%;
      min-height: 0;
      align-content: start;
      box-sizing: border-box;
      gap: 20px;
      padding: 20px 20px 28px;
      overflow-x: hidden;
      overflow-y: auto;
    }

    .dpt-session-top {
      display: grid;
      gap: 14px;
      padding-bottom: 18px;
      border-bottom: .5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, .18));
    }

    .dpt-session .dpt-header {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .dpt-session-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      box-sizing: border-box;
      width: 32px;
      height: 32px;
      border: .5px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, .25));
      border-radius: 9px;
      background: var(--dsw-alias-bg-layer-1, transparent);
      color: var(--dsw-alias-label-secondary, inherit);
    }

    .dpt-session-mark svg {
      width: 18px;
      height: 18px;
    }

    .dpt-session-heading-text {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    .dpt-session-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: nowrap;
    }

    .dpt-search-field {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 auto;
      box-sizing: border-box;
      min-width: 0;
      height: 38px;
      padding: 0 10px;
      border: .5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, .18));
      border-radius: 10px;
      background: var(--dsw-alias-bg-layer-1, transparent);
      transition: border-color .15s ease, box-shadow .15s ease;
    }

    .dpt-search-field:focus-within {
      border-color: var(--dsw-alias-state-business-primary, #4d6bfe);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary, #4d6bfe) 14%, transparent);
    }

    .dpt-search-icon {
      flex: none;
      width: 14px;
      height: 14px;
      color: var(--dsw-alias-label-caption, inherit);
    }

    .dpt-search {
      flex: 1 1 auto;
      min-width: 0;
      height: 100%;
      padding: 0;
      border: 0;
      border-radius: 0;
      outline: 0;
      background: transparent;
      color: var(--dsw-alias-label-primary, inherit);
      font: inherit;
      font-size: 12px;
      line-height: 18px;
      appearance: none;
      -webkit-appearance: none;
    }

    .dpt-search::placeholder {
      color: var(--dsw-alias-label-caption, inherit);
    }

    .dpt-search::-webkit-search-cancel-button,
    .dpt-search::-webkit-search-decoration {
      display: none;
    }

    .dpt-search:focus-visible {
      outline: 0;
    }

    .dpt-search-clear {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--dsw-alias-label-caption, inherit);
      cursor: pointer;
    }

    .dpt-search-clear:hover {
      background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .08));
      color: var(--dsw-alias-label-primary, inherit);
    }

    .dpt-search-clear svg {
      width: 12px;
      height: 12px;
    }

    .dpt-search-clear:focus-visible {
      outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
      outline-offset: 1px;
    }

    .dpt-session-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      min-height: 24px;
    }

    .dpt-session-summary-text {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      margin: 0;
      color: var(--dsw-alias-label-secondary, inherit);
      font-size: 11.5px;
      line-height: 18px;
    }

    .dpt-session-summary-dot {
      flex: none;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--dsw-alias-state-business-primary, #4d6bfe);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary, #4d6bfe) 14%, transparent);
    }

    .dpt-session-summary-dot[data-active='false'] {
      background: var(--dsw-alias-label-caption, inherit);
      box-shadow: none;
    }

    .dpt-overview {
      display: grid;
      gap: 7px;
      padding-top: 1px;
    }

    .dpt-overview-legend {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 16px;
      color: var(--dsw-alias-label-tertiary, inherit);
      font-size: 10.5px;
      line-height: 16px;
    }

    .dpt-overview-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }

    .dpt-overview-item > i {
      flex: none;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--dsw-alias-label-primary, currentColor);
    }

    .dpt-overview-count {
      color: var(--dsw-alias-label-secondary, inherit);
      font-family: var(--dpt-number-font);
      font-size: 11px;
      font-weight: 500;
      line-height: 16px;
      font-variant-numeric: tabular-nums;
    }

    .dpt-overview-item[data-state='pending'] {
      color: var(--dsw-alias-label-secondary, inherit);
    }

    .dpt-overview-item[data-state='pending'] > i {
      background: var(--dpt-accent);
    }

    .dpt-overview-item[data-state='disabled'] > i {
      background: color-mix(in srgb, var(--dsw-alias-label-primary, #888) 14%, transparent);
    }

    .dpt-overview-item[data-state='pending'] .dpt-overview-count {
      color: var(--dpt-accent);
    }

    .dpt-overview-item[data-state='disabled'] .dpt-overview-count {
      color: var(--dsw-alias-label-caption, inherit);
    }

    .dpt-overview-track {
      display: flex;
      gap: 2px;
      height: 4px;
      overflow: hidden;
      border-radius: 999px;
      background: color-mix(in srgb, var(--dsw-alias-label-primary, #888) 5%, transparent);
    }

    .dpt-overview-track > span {
      flex: 1 1 0;
      min-width: 2px;
      border-radius: 999px;
    }

    .dpt-overview-track > [data-state='enabled'] {
      background: var(--dsw-alias-label-primary, currentColor);
    }

    .dpt-overview-track > [data-state='pending'] {
      background: color-mix(in srgb, var(--dpt-accent) 58%, transparent);
    }

    .dpt-overview-track > [data-state='disabled'] {
      background: color-mix(in srgb, var(--dsw-alias-label-primary, #888) 17%, transparent);
    }

    .dpt-reset {
      justify-self: start;
      appearance: none;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--dsw-alias-state-business-primary, #4d6bfe);
      font: inherit;
      font-size: 11px;
      line-height: 16px;
      cursor: pointer;
    }

    .dpt-reset:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .dpt-reset:disabled {
      cursor: default;
      opacity: .45;
      text-decoration: none;
    }

    .dpt-reset:focus-visible {
      outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
      outline-offset: 2px;
      border-radius: 4px;
    }

    .dpt-reset-all {
      appearance: none;
      flex: 0 0 auto;
      height: 24px;
      padding: 0 2px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--dsw-alias-state-business-primary, #4d6bfe);
      font: inherit;
      font-size: 11px;
      line-height: 16px;
      cursor: pointer;
    }

    .dpt-reset-all:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .dpt-reset-all:disabled {
      cursor: default;
      opacity: .45;
      text-decoration: none;
    }

    .dpt-reset-all:focus-visible {
      outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe);
      outline-offset: 2px;
    }

    .dpt-search-empty {
      margin: 0;
      padding: 16px 0;
      color: var(--dsw-alias-label-caption, inherit);
      font-size: 12px;
      line-height: 18px;
      text-align: center;
    }

    .dpt-tab-icon {
      flex: none;
      width: 16px;
      height: 16px;
    }


    .dpt-catalog {
      position: relative;
      isolation: isolate;
      align-self: start;
      min-width: 0;
      min-height: max-content;
      overflow: visible;
      border: 1px solid color-mix(in srgb, var(--dpt-accent) 30%, var(--dsw-alias-border-l2, transparent));
      border-radius: 16px;
      background:
        radial-gradient(120% 130% at 4% 0%, color-mix(in srgb, var(--dpt-accent) 18%, transparent) 0%, transparent 58%),
        color-mix(in srgb, var(--dpt-accent) 5%, var(--dsw-alias-bg-layer-1, transparent));
      box-shadow:
        inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-bg-overlay, #fff) 26%, transparent),
        0 14px 36px -30px rgba(0, 0, 0, .65);
    }

    .dpt-catalog-heading {
      margin: 0;
    }

    .dpt-catalog-toggle {
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr) auto 28px;
      grid-template-areas:
        'mark copy count chevron'
        'ruler ruler ruler ruler';
      align-items: center;
      gap: 0 12px;
      box-sizing: border-box;
      width: 100%;
      padding: 16px 16px 11px;
      border: 0;
      border-radius: 16px;
      background: transparent;
      color: var(--dsw-alias-label-primary, inherit);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    .dpt-catalog-toggle:focus-visible {
      outline: 2px solid var(--dpt-accent);
      outline-offset: 3px;
    }

    .dpt-catalog-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      grid-area: mark;
      width: 36px;
      height: 36px;
      box-sizing: border-box;
      border: 1px solid color-mix(in srgb, var(--dpt-accent) 28%, transparent);
      border-radius: 11px;
      background: color-mix(in srgb, var(--dpt-accent) 14%, transparent);
      color: var(--dpt-accent);
    }

    .dpt-catalog-mark svg {
      width: 18px;
      height: 18px;
    }

    .dpt-catalog-copy {
      display: grid;
      grid-area: copy;
      gap: 2px;
      min-width: 0;
    }

    .dpt-catalog-title {
      overflow: hidden;
      color: var(--dsw-alias-label-primary, inherit);
      font-family: var(--dpt-serif);
      font-size: 19px;
      font-weight: 500;
      letter-spacing: .02em;
      line-height: 25px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dpt-catalog-description {
      overflow: hidden;
      color: var(--dsw-alias-label-secondary, inherit);
      font-size: 11px;
      line-height: 16px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dpt-catalog-count {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      grid-area: count;
      flex: none;
      font-family: var(--dpt-number-font);
      font-variant-numeric: tabular-nums;
    }

    .dpt-catalog-number {
      color: var(--dpt-accent);
      font-family: var(--dpt-number-font);
      font-size: 28px;
      font-weight: 400;
      letter-spacing: -.05em;
      line-height: 28px;
    }

    .dpt-catalog-unit {
      color: var(--dsw-alias-label-tertiary, inherit);
      font-family: var(--dsw-font-family, inherit);
      font-size: 9.5px;
      letter-spacing: .04em;
      line-height: 13px;
    }

    .dpt-catalog-chevron {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      grid-area: chevron;
      width: 28px;
      height: 28px;
      border: 1px solid color-mix(in srgb, var(--dpt-accent) 20%, transparent);
      border-radius: 50%;
      color: var(--dpt-accent);
    }

    .dpt-catalog-chevron svg {
      width: 15px;
      height: 15px;
      transform: rotate(0);
      transition: transform .18s ease;
    }

    .dpt-catalog-toggle[aria-expanded='true'] .dpt-catalog-chevron svg {
      transform: rotate(90deg);
    }

    .dpt-catalog-ruler {
      display: flex;
      align-items: flex-end;
      grid-area: ruler;
      gap: 7px;
      height: 10px;
      margin-top: 12px;
      overflow: hidden;
    }

    .dpt-catalog-ruler-group {
      display: flex;
      flex-basis: 0;
      flex-shrink: 0;
      align-items: flex-end;
      justify-content: space-between;
      gap: 2px;
      min-width: 0;
      height: 100%;
    }

    .dpt-catalog-ruler-tick {
      display: block;
      flex: 0 0 2px;
      width: 2px;
      height: 4px;
      border-radius: 1px;
      background: color-mix(in srgb, var(--dpt-accent) 40%, transparent);
    }

    .dpt-catalog-ruler-group > .dpt-catalog-ruler-tick:first-child {
      height: 8px;
      background: color-mix(in srgb, var(--dpt-accent) 82%, transparent);
    }

    .dpt-catalog-body {
      display: grid;
      gap: 4px;
      padding: 7px 8px 10px;
      border-top: 1px solid color-mix(in srgb, var(--dpt-accent) 17%, transparent);
    }

    .dpt-catalog-body > .dpt-section {
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px solid color-mix(in srgb, var(--dpt-accent) 17%, transparent);
    }

    .dpt-catalog-body .dpt-source-title {
      margin-top: 5px;
      padding-left: 5px;
      color: var(--dsw-alias-label-caption, inherit);
    }

    .dpt-catalog-body .dpt-source-title::after {
      background: color-mix(in srgb, var(--dpt-accent) 18%, transparent);
    }

    .dpt-catalog-body .dpt-group-title {
      margin: 0;
    }

    .dpt-catalog-body .dpt-group-toggle {
      padding: 6px 5px;
      border-radius: 9px;
    }

    .dpt-catalog-body .dpt-group-toggle:not(:disabled):hover {
      background: color-mix(in srgb, var(--dpt-accent) 7%, transparent);
    }

    @media (prefers-reduced-motion: reduce) {
      .dpt-section-toggle,
      .dpt-group-toggle,
      .dpt-caret,
      .dpt-group-caret,
      .dpt-catalog-chevron svg,
      .dpt-row,
      .dpt-state,
      .dpt-search-field {
        transition: none;
      }
    }
    `;function Ct(){if(typeof document>"u")return()=>{};if(document.querySelector(`style[data-plugin-css="${Xe}"]`)!==null)return()=>{};let e=document.createElement("style");return e.dataset.plugin="dsh-progressive-tools",e.dataset.pluginCss=Xe,e.textContent=Et,document.head.append(e),()=>e.remove()}function he({size:e=22,className:t}={}){return a("svg",{width:e,height:e,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.7,strokeLinecap:"round",strokeLinejoin:"round",className:t,"aria-hidden":!0},a("path",{d:"M4 7h10M18 7h2M4 17h4M12 17h8"}),a("circle",{cx:16,cy:7,r:2.1}),a("circle",{cx:10,cy:17,r:2.1}))}var co="dsh-progressive-tools/tool-selection";function _t(e){return{id:ce,kind:co,priority:"extension",title:()=>e("sessionTabTitle"),guide:[{id:"tool-selection",order:30,title:()=>e("sessionTabTitle"),description:()=>e("sessionGuideDescription"),icon:he}]}}function Nt(e,t){return e.map(o=>{let r=o.fixed?void 0:dt(t,o.name),n=o.fixed?"enabled":r??o.globalState;return{...o,sessionState:n,override:o.fixed?null:r??null,enabled:n==="enabled",disabled:n==="disabled"}})}function po(e,t){return Number(t.fixed)-Number(e.fixed)||e.name.localeCompare(t.name)}function At(e){return e.kind==="builtin"?`dpt-session-group-${e.id.replace("builtin:","")}`:`dpt-session-group-${e.id.replaceAll(":","-")}`}function Lt(e){let{sessionId:t,t:o,loadSessionCatalog:r,saveSessionTool:n,clearSessionTools:l,subscribeOverrides:g}=e,[p,u]=S(null),[d,m]=S([]),[c,x]=S(!0),[F,b]=S(""),[w,U]=S(!1),[le,O]=S(0),[R,Z]=S(""),[P,J]=S({enabled:!0,pending:!1,disabled:!0}),[xe,de]=S({}),T=H(!0),G=H(!1),k=H(null),ne=H(null),Ne=H(null),E=H(t);E.current=t;let I=p!==null&&p.sessionId===t;oe(()=>(T.current=!0,()=>{T.current=!1}),[]),oe(()=>{let i=!1;return x(!0),u(null),m([]),U(!1),G.current=!1,k.current=null,ne.current=null,b(""),Z(""),J({enabled:!0,pending:!1,disabled:!0}),de({}),r(t).then(h=>{i||!T.current||(u(h),m(Array.isArray(h.overrides)?[...h.overrides]:[]),k.current=h.revision??null)}).catch(h=>{!i&&T.current&&b(o("unavailable",{reason:re(h)}))}).finally(()=>{!i&&T.current&&x(!1)}),()=>{i=!0}},[t,le,r]),oe(()=>{if(I)return g(t,i=>{if(!T.current||E.current!==t||i===null||typeof i!="object"||!Array.isArray(i.tools))return;let h={revision:i.revision??null,tools:[...i.tools]};if(ne.current=h,G.current)return;let v=h.revision;v!==null&&(k.current===null||v>k.current)&&(k.current=v,m(h.tools))})},[t,I,g]),oe(()=>{if(!I)return;let i=()=>{G.current||!T.current||r(t).then(h=>{if(!T.current||E.current!==t||G.current)return;let v=h.revision??null;v!==null&&k.current!==null&&v<k.current||(u(h),m(Array.isArray(h.overrides)?[...h.overrides]:[]),k.current=v)}).catch(()=>{})};return window.addEventListener("focus",i),()=>window.removeEventListener("focus",i)},[t,r,I]);let K=z(()=>p===null?null:Pe(p.search),[p]),N=z(()=>{let i=R.trim();if(K===null||i==="")return null;let h=Be(K,i,Number.MAX_SAFE_INTEGER);return{names:new Set(h.map(v=>v.name)),rank:new Map(h.map((v,V)=>[v.name,V]))}},[K,R]);async function ye(){let i=ne.current;return ne.current=null,i===null||i.revision===null||k.current!==null&&i.revision<=k.current?!1:(k.current=i.revision,m(i.tools),!0)}function Ae(){G.current=!0,U(!0),b("")}async function W(i){!T.current||E.current!==i||(G.current=!1,U(!1),await ye())}async function Y(i,h){if(G.current||p===null||i.fixed)return;let v=d;m(lt(d,i.name,h)),Ae();let V=!1;try{let j=await n(t,i.name,h);if(!T.current||E.current!==t)return;j&&Array.isArray(j.overrides)&&(k.current=j.revision??k.current,m([...j.overrides])),V=!0}catch(j){if(!T.current||E.current!==t)return;b(o("sessionSaveFailed",{reason:re(j)}))}finally{T.current&&E.current===t&&(V||await ye()||m(v),await W(t))}}async function ee(){if(G.current||p===null||d.length===0)return;let i=d;m([]),Ae();let h=!1;try{let v=await l(t);if(!T.current||E.current!==t)return;k.current=v?.revision??k.current,m(v&&Array.isArray(v.overrides)?[...v.overrides]:[]),h=!0}catch(v){if(!T.current||E.current!==t)return;b(o("sessionSaveFailed",{reason:re(v)}))}finally{T.current&&E.current===t&&(h||await ye()||m(i),await W(t))}}let Q=z(()=>p===null?[]:Nt(p.tools,d),[p,d]),M=R.trim()!=="",ve=N===null?Q:Q.filter(i=>N.names.has(i.name)),$=N===null?[...ve].sort(po):[...ve].sort((i,h)=>(N.rank.get(i.name)??Number.MAX_SAFE_INTEGER)-(N.rank.get(h.name)??Number.MAX_SAFE_INTEGER)||i.name.localeCompare(h.name)),te=$.filter(i=>i.sessionState==="enabled"),X=$.filter(i=>i.sessionState==="pending"),ae=$.filter(i=>i.sessionState==="disabled"),B=p===null?{builtin:[],plugins:[]}:me(X,p.groups),je=p===null?new Set:new Set(p.tools.filter(i=>!i.fixed).map(i=>i.name)),Le=d.filter(i=>!je.has(i.name)).length;function we(i){M||J(h=>({...h,[i]:!h[i]}))}function Re(i){M||de(h=>({...h,[i]:!h[i]}))}function q(i){return M||P[i]}function Se(i){return a("ul",{className:s.list},i.map(h=>a(_e,{key:h.name,tool:h,t:o,busy:w,autoload:!1,state:h.sessionState,onState:(v,V)=>Y(v,V),onReset:v=>Y(v,null)})))}function Te(i,h,v,V){let j=M||xe[i]===!0;return{id:h,title:v,count:V.tools.length,expanded:j,toggleLabel:j?o("collapseSection",{section:v}):o("expandSection",{section:v}),onToggle:()=>Re(i),locked:M,rows:Se(V.tools)}}let Ke=o("enabledLabel"),We=o("disabledLabel"),Ie=o("enabled",{count:String(te.length)}),De=o("pending",{count:String(X.length)}),f=o("disabled",{count:String(ae.length)}),y=te.length===0?a("p",{className:s.help},o("sessionEmptyEnabled")):Se(te),_=X.length===0?a("p",{className:s.help},o("sessionEmptyPending")):a(C,null,B.builtin.length===0?null:a(C,null,a("h5",{className:s.sourceTitle},o("builtinTools")),B.builtin.map(i=>{let h=o(i.labelKey);return a(se,{key:i.id,...Te(i.id,At(i),h,i)})})),B.plugins.length===0?null:a(C,null,a("h5",{className:s.sourceTitle},o("pluginTools")),B.plugins.map(i=>{let h=i.labelKey!==null?o(i.labelKey):i.label===null?o("groupOther"):i.label;return a(se,{key:i.id,...Te(i.id,At(i),h,i)})}))),D=ae.length===0?a("p",{className:s.help},o("sessionEmptyDisabled")):Se(ae),A=a(ie,{id:"dpt-session-disabled-tools",label:We,count:ae.length,tone:"disabled",expanded:q("disabled"),toggleLabel:q("disabled")?o("collapseSection",{section:f}):o("expandSection",{section:f}),onToggle:()=>we("disabled"),body:D,headingLevel:5,locked:M}),Ot=X.length===1?o("catalogUnitOne"):o("catalogUnit"),Mt=[...B.builtin,...B.plugins].map(i=>i.tools.length),nt=p!==null&&!I,at=F!==""&&!nt,Ft=a("div",{className:s.sessionTop},a("header",{className:s.header},a("span",{className:s.sessionMark,"aria-hidden":!0},a(he,{size:18})),a("div",{className:s.sessionHeadingText},a("h3",{className:s.title},o("sessionTitle")),a("p",{className:s.description},o("sessionDescription")))),at?a("div",{className:s.alert},a("p",{className:s.error,role:"alert"},F),a("button",{type:"button",className:s.retry,onClick:()=>{b(""),O(i=>i+1)}},o(I?"refresh":"retry"))):null,I?a(C,null,a("div",{className:s.sessionBar},a("div",{className:s.searchField},a(Me,{className:s.searchIcon}),a("input",{className:s.search,type:"search",value:R,"aria-label":o("searchLabel"),placeholder:o("searchPlaceholder"),autoComplete:"off",spellCheck:!1,disabled:c,ref:Ne,onChange:i=>Z(i.target.value)}),R===""?null:a("button",{type:"button",className:s.searchClear,"aria-label":o("searchClear"),onClick:()=>{Z(""),Ne.current?.focus()}},a(Fe)))),a("div",{className:s.sessionSummary},a("p",{className:s.sessionSummaryText},a("span",{className:s.sessionSummaryDot,"data-active":d.length>0?"true":"false","aria-hidden":!0}),d.length===0?o("sessionAllInherited"):o("sessionCustomized",{count:String(d.length)})),d.length===0?null:a("button",{type:"button",className:s.resetAll,disabled:w,onClick:()=>{ee()}},o("sessionResetAll"))),a(Ce,{counts:{enabled:te.length,pending:X.length,disabled:ae.length},t:o}),Le===0?null:a("p",{className:s.help},o("sessionHiddenChoices",{count:String(Le)}))):null),Ut=I?M&&ve.length===0?a("p",{className:s.searchEmpty},o("noMatches")):a(C,null,a(ie,{id:"dpt-session-enabled-tools",label:Ke,count:te.length,tone:"enabled",expanded:q("enabled"),toggleLabel:q("enabled")?o("collapseSection",{section:Ie}):o("expandSection",{section:Ie}),onToggle:()=>we("enabled"),body:y,locked:M}),a(Ee,{id:"dpt-session-pending-tools",label:o("pendingCatalog"),description:o("pendingCatalogDescription"),count:X.length,unitLabel:Ot,segments:Mt,expanded:q("pending"),toggleLabel:q("pending")?o("collapseSection",{section:De}):o("expandSection",{section:De}),onToggle:()=>we("pending"),body:a(C,null,_,A),locked:M})):c||nt?a("p",{className:s.help,role:"status"},o("loading")):at?null:a("button",{type:"button",className:s.retry,onClick:()=>O(i=>i+1)},o("retry"));return a("section",{className:`${s.root} ${s.session}`},Ft,Ut)}function Rt({useTabInfo:e}){let{tab:t}=e();return a(C,null,a(he,{size:16,className:s.tabIcon}),t.title)}var It=["slots","locale","connection"];function uo(e,t,o){let r=!1,n,l,g=()=>{if(r||n!==void 0)return;let u=e.sessions.binding(t)?.session?.projections.faceOf(it);u!==void 0&&(n=u.subscribe(()=>o(u.getSnapshot())),l!==void 0&&(clearInterval(l),l=void 0),o(u.getSnapshot()))};return g(),n===void 0&&(l=setInterval(g,1e3)),()=>{r=!0,l!==void 0&&clearInterval(l),n!==void 0&&n()}}function Dt(e){e.effect(Ct),e.effect(()=>e.locale.register(ke,{zh:Ve,en:qe}),"dsh-progressive-tools: dictionaries");let t=e.locale.bind(ke),o=()=>pt(e),r=n=>pe(e,"setTools",{visible:n.visible,disabled:n.disabled});e.slots.inject(Qe,()=>e.slots.register({name:Qe,key:ce,locale:ke,inject:()=>({loadCatalog:o,saveTools:r,t})},kt)),e.inject(["sidebarRightTabs","sessions"],n=>{let l=d=>ut(n,d),g=(d,m,c)=>gt(n,d,m,c),p=d=>mt(n,d),u=(d,m)=>uo(n,d,m);n.effect(()=>n.sidebarRightTabs.register(_t(t)),"dsh-progressive-tools: session tool selection type"),n.effect(()=>n.slots.inject("sidebar.right.pane.tab",()=>n.slots.register({name:"sidebar.right.pane.tab",key:ce,locale:ke,inject:d=>({sessionId:d,loadSessionCatalog:l,saveSessionTool:g,clearSessionTools:p,subscribeOverrides:u,t})},Lt)),"dsh-progressive-tools: session tool selection page"),n.effect(()=>n.slots.inject("sidebar.right.pane.tab.title",()=>n.slots.register({name:"sidebar.right.pane.tab.title",key:ce},Rt)),"dsh-progressive-tools: session tool selection title")})}var go={inject:It,apply:Dt};
    return module.exports.default ?? module.exports
  },
})
