<div align="center">
  <img src="./assets/icon.svg" width="80" height="80" alt="DSH Progressive Tools 图标">
  <h1>DSH Progressive Tools</h1>
  <p><strong>让请求前缀保持小且逐字节稳定，其余工具按需发现。</strong></p>
  <p>
    <a href="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml"><img src="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./package.json"><img src="https://img.shields.io/github/package-json/v/eliotOrderson/dsh-progressive-tools" alt="版本"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="许可证"></a>
    <img src="https://img.shields.io/badge/host-0.3.0--rc.4-blue.svg" alt="宿主 0.3.0-rc.4">
    <img src="https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-brightgreen.svg" alt="Node 24.22.3 或 26.13.1">
  </p>
  <p>
    <a href="#快速开始">快速开始</a> ·
    <a href="./docs/requirements.md">需求</a> ·
    <a href="./docs/configuration.md">配置</a> ·
    <a href="./docs/architecture.md">架构</a> ·
    <a href="./docs/migration.md">升级</a> ·
    <a href="./docs/troubleshooting.md">问题排查</a> ·
    <a href="./README.md">English</a>
  </p>
</div>

DeepSeek Harness 会在每次请求里发送所有已注册工具的定义，而中途改变这个列表会破坏供应方的上下文缓存。本插件用同一套组合启动，只把稳定的工具面放进请求，完整目录留在进程内存里；被发现后分发出去的调用仍走 Harness 原有的执行管线。

**适合注册了几十个工具的 profile。** 在本仓库的 100 轮基准里，71 个已注册工具最终只有 9 个定义进入请求，且整个发现过程中前缀保持不变。那次基准用的是当时默认的 9 定义工具面；当前 bundle 默认值以“配置”一节为准。

<p align="center">
  <img src="docs/assets/tool-page.png" alt="插件在“插件”页里的管理界面：当前组合的全部工具按已启用、按需和已禁用分组，每行一个三态控件" width="880">
</p>

*管理页跟随应用本身的语言和主题；此截图使用中文界面。*

## 快速开始

**从 GitHub Release 安装（推荐）。** 每个 Release 都附带预构建 tarball，里面带 `lib/`，不需要构建，也不需要 pnpm 构建授权：

```sh
dsh plugin --profile web add \
  https://github.com/eliotOrderson/dsh-progressive-tools/releases/latest/download/dsh-progressive-tools.tgz
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

需要固定版本时，改用对应 tag 的 asset，例如
`https://github.com/eliotOrderson/dsh-progressive-tools/releases/download/v0.12.1/mr.robot-dsh-progressive-tools-0.12.1.tgz`。

**从源码 checkout 安装（开发）。**

```sh
pnpm install && pnpm run build
dsh plugin --profile web add link:$PWD
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

`@mr.robot/dsh-progressive-tools` 尚未发布到 npm。旧的
`@everclear077/dsh-progressive-tools` 停在 `0.6.0`，适配宿主 `0.1.7-rc.2`。
要求 Node.js `^24.22.3` 或 `>=26.13.1`，宿主 `0.3.0-rc.4` 及其精确的 core
peer 版本，并使用 native root 工具注册表；PTC root 注册表不受支持，因为它
的 bindings 没有通过 `ctx.tools` 暴露。无作用域的 npm 名
`dsh-progressive-tools` 属于其他账号。

启动后打开 **插件** 页，进入本插件自己的条目即可设置每个工具的状态。组合结果里应只有一行
`dsh-progressive-tools`，上面的 dump 命令可以确认。

## 解决什么问题

每个可见工具定义都会在每次请求里消耗输入 token，而中途修改工具列表会降低上下文缓存复用。渐进式披露需要同时满足两点：首请求足够小，后续请求的工具与系统前缀逐字节稳定。默认的 `stable-proxy` 模式提供这个契约：

<p align="center">
  <img src="docs/assets/stable-proxy-flow.zh-CN.png" alt="stable-proxy 流程：完整注册表留在进程内存，拆成可搜索目录和冻结请求面；三条路径分别直达原有管线、搜索后分发，或被单调 guard 拒绝" width="920">
</p>

搜索只改变对话历史，不改变顶层工具列表。被选中的真实工具仍然经过审批、guard、参数校验、超时包装、结果策略、延迟上下文和取消。默认工具面保留日常调用 —— `read`、`write`、`edit`、`bash`、`web_search`、`todo_write`、`skill` 和 `ask_user_question` —— 因为为它们做一次“搜索再分发”比直接携带 schema 更贵。

## 使用

直连面包含 `tool_search`、`tool_dispatch`、组合中实际存在的 `alwaysVisible` 工具，以及当前工具模式所需的 Code Mode 传输工具；其余全部延迟。发现用任务描述查询：

```json
{ "query": "浏览器页面操作", "max_results": 2 }
```

模型看到的是紧凑纯文本，一行一个签名，外加一行家族成员：

```text
wait_agent(timeout_ms?: integer) — Wait for input at your next step, including agent messages. Pending input is delivered later.
send_message(agent: string, message: string) — Send a message to an agent. Returns delivery confirmation.

family agent-teams: team_task_create, wait_agent*, send_message*
(* = schema in this result; ! = already in history; ~ = Skill contract; unmarked = dispatchable, definition not in this result — search the exact name)
```

`?` 表示可选参数，枚举渲染成 `"a" | "b"`。已在会话中展示过的定义，重复搜索只返回签名。当签名会掩盖嵌套结构或带约束的标量时，会多一行 `schema:` 给出 canonical 参数；`reload: true` 强制所有命中都带 schema。canonical 值仍是 JSON，供程序和 resume 使用。

分发把精确名字放在 `tool`，目标参数放在 `arguments`；目标没有参数时省略 `arguments`：

```json
{ "tool": "browser_open", "arguments": { "url": "https://example.com" } }
```

`tool_search` 也支持 `{"action":"status"}`，列出全部延迟家族及成员名。家族 id 与其唯一成员同名时只列出一行。默认只用于浏览，分发没见过的名字仍需一次精确名搜索；希望即时放行的部署可以开启 `statusGrantsDiscovery: true`。搜索结果只是追加的历史内容，永远不向顶层请求添加原生定义。

## 实测影响

下表的对比是同一本地 profile 中 100 个可比轮次，插件**关闭**（宿主每轮发送全部 71 个定义）与该次基准使用的 9 定义默认面：

| 指标 | 插件关闭 | 插件开启 | 变化 |
| --- | ---: | ---: | ---: |
| 每请求可见工具 | 71 | 9 | −87% |
| 未缓存输入 token | 130,122 | 155,823 | +20% |
| 输出 token | 28,532 | 24,418 | −14% |
| 缓存读 token | 3,133,428 | 663,687 | −79% |
| 平均延迟 | 45.2 s | 20.9 s | −54% |

目录浏览和“名字不存在”探测会因为发现结果进入历史而增加未缓存输入。合计 token 量不是供应商账单，`omittedDefinitionTokens` 只是估算，不是净节省。用自己的 profile 复测：`pnpm run cache-report <session-id>` 会读取真实会话日志，报告每一步的缓存命中以及所有请求头变化。

## 配置

默认配置行随 bundle patch 提供；profile 的 `cordis.patch.yml` 在这一层之后应用：

```yaml
- id: dsh-progressive-tools
  config:
    mode: stable-proxy
    maxResults: 2
    requireDiscovery: true
    alwaysVisible:
      - read
      - edit
      - bash
      - skill
      - write
      - web_search
      - todo_write
      - ask_user_question
```

profile 行会整体替换 bundle 行的 `config` 对象，所以手写的行应带上它需要的全部字段；管理页保存时更新该行的 `alwaysVisible` 和 `disabledTools`，并保留行内其他键。分组规则、通配符、`skillBindings` 与全部选项见[配置参考](./docs/configuration.md)。

## 在插件页面管理工具

打开 **插件**，进入本插件自己的条目。这个页面修改的是所有会话共用的全局配置；它按 **已启用**、**按需** 和 **已禁用** 三组列出当前组合里的全部工具（包括 agent preset 按 agent 挂载的工具）。每一行通过 profile 的配置编辑器写入 `alwaysVisible` 和 `disabledTools`：

- **已启用**：工具定义每轮请求都直接出现在工具面上，可直接调用。
- **按需**：进入按需目录；模型用 `tool_search` 发现，经 `tool_dispatch` 调用。
- **已禁用**：从所有模型可达路径移除。

分区上方有搜索框，用与会话页相同的引擎按名称、描述、分组别名和中文词过滤并排序全部工具；查询期间分区锁定展开，清空查询后恢复原有折叠状态。

按需的内置工具按功能分组，插件注入的工具按插件分组；按需目录卡片同时收纳按需分组和已禁用子分区，目录卡和其中的子分组默认收起，可以独立展开。`tool_search` 和插件传输工具属于固定项；在 live agent 自身作用域注册的工具保持锁定，页面会标出这两类。禁用会把这个名字从直连面、按需目录、Code Mode 绑定、提示词引导和能力摘要中移除；它是模型可达性设置，不是卸载，也不是授权边界。保存、autoload、通配符与忽略条目的完整规则见[配置参考](./docs/configuration.md#tool-states-and-plugin-page)。

## 为单个会话裁剪工具

打开一个会话，点击右侧栏的 **工具裁剪**。页面先继承全局工具面，再叠加单个工具的显式选择；这里不会修改全局配置，也不影响其他会话。

<p align="center">
  <img src="docs/assets/session-tools.png" alt="右侧栏的“工具裁剪”页面：仅当前会话生效的覆盖项、三态控件、会话级统计与按需目录卡片" width="560">
</p>

*右侧栏的会话级工具页；此截图使用中文界面，展示仅当前会话启用一个按需工具、禁用一个全局已启用工具的状态。*

页面复用全局页的搜索与分组。会话可以启用、延迟或禁用可编辑工具；固定插件工具和 agent 作用域工具保持锁定。**恢复继承**删除单个选择，**全部恢复继承**删除全部选择。选择以本插件拥有的记录保存在该会话日志里，resume 后仍生效，fork 时会复制，移除插件后保持惰性。选择在下次准备该会话工具面时生效，并可能让该会话前缀缓存重置一次。保留名与搜索行为见[按会话选择](./docs/configuration.md#per-session-tool-choices)。

## 安全语义

- 稳定模式用 `tools.restrict()` 收窄 Agent 作用域的工具视图；注册表仍持有全部工具定义。
- 单调路由 guard 拒绝隐藏名字的直接调用，只放行分发器拥有的嵌套调用。`tool_dispatch` 带着原 agent、signal、root 调用标识和真实工具名重新进入原管线，因此审批、校验、超时和沙箱策略照常生效。
- 禁用与会话选择都是模型可达性设置，不是授权边界。已经进入对话历史的 schema 或搜索结果无法删除。

完整不变量见[需求](./docs/requirements.md#invariants)；嵌套宿主分发记录与客户端重建见[架构](./docs/architecture.md#dispatch)。

## 开发

运行 `pnpm install`、`pnpm run check` 和 `pnpm peers check`；改动与发布规则见 [CONTRIBUTING](./CONTRIBUTING.md)，测试边界与证据限制见[测试说明](./docs/testing.md)。

## 许可证

[MIT](./LICENSE)
