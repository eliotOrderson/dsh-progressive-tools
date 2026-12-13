<div align="center">
  <img src="./assets/icon.svg" width="80" height="80" alt="DSH Progressive Tools 图标">
  <h1>DSH Progressive Tools</h1>
  <p><strong>让请求前缀保持小且逐字节稳定，其余工具按需发现。</strong></p>
  <p>
    <a href="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml"><img src="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./package.json"><img src="https://img.shields.io/github/package-json/v/eliotOrderson/dsh-progressive-tools" alt="版本"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="许可证"></a>
    <img src="https://img.shields.io/badge/host-0.2.2--rc.5-blue.svg" alt="宿主 0.2.2-rc.5">
    <img src="https://img.shields.io/badge/node-%5E22.19.0%20%7C%7C%20%3E%3D24.0.0-brightgreen.svg" alt="Node 22.19 或 24">
  </p>
  <p>
    <a href="#快速开始">快速开始</a> ·
    <a href="./docs/configuration.md">配置</a> ·
    <a href="./docs/architecture.md">架构</a> ·
    <a href="./docs/migration.md">升级</a> ·
    <a href="./docs/troubleshooting.md">问题排查</a> ·
    <a href="./README.md">English</a>
  </p>
</div>

DeepSeek Harness 会在每次请求里发送所有已注册工具的定义，而中途改变这个列表
会破坏供应方的上下文缓存。本插件用同一套组合启动，但只把很小的固定工具面放进
请求：`tool_search`、`tool_dispatch` 和少量常驻工具；完整目录留在进程内存里，
每次分发仍走 Harness 原有的执行管线。

**适合注册了几十个工具的 profile。** 在本仓库的 100 轮基准里，71 个已注册工具
最终只有 9 个定义进入请求，且整个发现过程中前缀保持不变。那次基准用的是当时默认的
9 定义工具面；当前 bundle 默认值以“配置”一节为准。

<p align="center">
  <img src="docs/assets/tool-page.png" alt="插件在“插件”页里的管理界面：当前组合的全部工具按已启用和未启用分组，每行一个开关" width="880">
</p>

*管理页跟随应用本身的语言和主题；此截图使用中文界面。*

## 快速开始

**从 GitHub Release 安装（推荐）。** 每个 Release 都附带预构建 tarball，里面
带 `lib/`，不需要构建，也不需要 pnpm 构建授权：

```sh
dsh plugin --profile web add \
  https://github.com/eliotOrderson/dsh-progressive-tools/releases/latest/download/dsh-progressive-tools.tgz
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

需要固定版本时，改用对应 tag 的 asset，例如
`https://github.com/eliotOrderson/dsh-progressive-tools/releases/download/v0.10.0/mr.robot-dsh-progressive-tools-0.10.0.tgz`。

**从源码 checkout 安装（开发）。**

```sh
pnpm install && pnpm run build
dsh plugin --profile web add link:$PWD
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

`@mr.robot/dsh-progressive-tools` 尚未发布到 npm。旧的
`@everclear077/dsh-progressive-tools` 停在 `0.6.0`，适配宿主 `0.1.7-rc.2`；
本包发布后，同一条命令可改用
`npm:@mr.robot/dsh-progressive-tools@<version>`。

启动后打开 **插件** 页，进入本插件自己的条目即可开关工具。组合结果里应当只有
一行 `dsh-progressive-tools`，上面的 dump 命令可以确认。要求 Node.js
`^22.19.0` 或 `>=24.0.0`，宿主 `0.2.2-rc.5` 及其精确的 core peer 版本。
无作用域的 npm 名 `dsh-progressive-tools` 属于其他账号；本包的作用域名是
`@mr.robot/dsh-progressive-tools`。

## 解决什么问题

每个可见工具定义都会在每次请求里消耗输入 token，而中途修改工具列表会降低上下文
缓存复用。渐进式披露需要同时满足两点：首请求足够小，后续请求的工具与系统前缀
逐字节稳定。默认的 `stable-proxy` 模式提供这个契约：

<p align="center">
  <img src="docs/assets/stable-proxy-flow.zh-CN.png" alt="stable-proxy 流程：完整注册表留在进程内存，拆成可搜索目录和冻结请求面；三条路径分别直达原有管线、搜索后分发，或被单调 guard 拒绝" width="920">
</p>

搜索只改变对话历史，不改变顶层工具列表。被选中的真实工具仍然经过审批、guard、
参数校验、超时包装、结果策略、延迟上下文和取消。默认工具面保留日常任务几乎每轮都会
用到的工具——`read`、`write`、`edit`、`bash`、`web_search`、`todo_write`、`skill`
和 `ask_user_question`——因为为它们做一次“搜索再分发”比直接携带 schema 更贵。

## 使用

直连面包含 `tool_search`、`tool_dispatch`、组合中实际存在的 `alwaysVisible`
工具，以及当前工具模式所需的 Code Mode 传输工具；其余全部延迟。发现用任务描述
查询：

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

`?` 表示可选参数，枚举渲染成 `"a" | "b"`。已在会话中展示过的定义，重复搜索只
返回签名。当签名会掩盖嵌套结构或带约束的标量时，会多一行 `schema:` 给出
canonical 参数；`reload: true` 强制所有命中都带 schema。canonical 值仍是 JSON，
供程序和 resume 使用。

分发把精确名字放在 `tool`，目标参数放在 `arguments`；目标没有参数时省略
`arguments`：

```json
{ "tool": "browser_open", "arguments": { "url": "https://example.com" } }
```

`tool_search` 也支持 `{"action":"status"}`，列出全部延迟家族及成员名。默认只用于
浏览，分发没见过的名字仍需一次精确名搜索；希望即时放行的部署可以开启
`statusGrantsDiscovery: true`。搜索结果只是追加的历史内容，永远不向顶层请求
添加原生定义。

## 实测影响

下表的对比是同一本地 profile 中 100 个可比轮次，插件**关闭**（宿主每轮发送全部
71 个定义）与该次基准使用的 9 定义默认面：

| 指标 | 插件关闭 | 插件开启 | 变化 |
| --- | ---: | ---: | ---: |
| 每请求可见工具 | 71 | 9 | −87% |
| 未缓存输入 token | 130,122 | 155,823 | +20% |
| 输出 token | 28,532 | 24,418 | −14% |
| 缓存读 token | 3,133,428 | 663,687 | −79% |
| 平均延迟 | 45.2 s | 20.9 s | −54% |

目录浏览和“名字不存在”探测会因为发现结果进入历史而增加未缓存输入；那次基准里
普通文件类任务的未缓存输入基本持平，缓存读则大幅下降（当时 `glob`/`grep` 在
稳定面上，当前默认列表已把它们改为延迟）。合计 token 量不是供应商账单，
`omittedDefinitionTokens` 只是估算，不是净节省。数字是当前宿主工具组合的快照：
目录越大缓存节省越明显，任务越依赖延迟工具，发现成本也越高。

> [!TIP]
> 用自己的 profile 复测：`pnpm run cache-report <session-id>` 会读取真实会话
> 日志，报告每一步的缓存命中以及所有请求头变化。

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

profile 行会整体替换 bundle 行的 `config` 对象，所以手写的行应带上它需要的全部
字段；管理页保存时只更新该行的 `alwaysVisible`，并保留行内其他键。家族规则只改善搜索，不改变稳定面：

```yaml
- id: dsh-progressive-tools
  config:
    groups:
      - id: browser
        description: 浏览器导航与页面交互
        aliases: [browser, web page, 浏览器]
        include: [browser_*]
      - id: database
        description: 数据库检查与查询
        aliases: [database, sql, 数据库]
        include: [db_*, sql_*]
```

分组规则是静态配置：过宽的规则会解锁不相关的名字（`dynamic` 模式下尤其明显），
任何配置改动都会带来一次性的前缀字节变化。完整字段、通配符、
`skillBindings`、接入清单和 `dynamic` 迁移见[配置参考](./docs/configuration.md)。

## 在插件页面管理工具

打开 **插件**，进入本插件自己的条目。页面按 **已启用** 和 **未启用** 两组列出
当前组合里的全部工具（包括 agent preset 按 agent 挂载的工具），每个开关都通过
profile 的配置编辑器写入 `alwaysVisible`。未启用的内置工具按功能分组，插件注入的
工具按插件分组；已启用和未启用两个区域、以及未启用区域里的每个子分组都可以独立
展开或收起，子分组默认收起。挂载在 agent 自身
作用域里的工具无法被限制，页面会把它们标为固定。关闭一个工具只是把它移入按需目录：
模型仍可用 `tool_search` 找到它，并通过 `tool_dispatch` 调用。

> [!NOTE]
> `tool_search` 和 `tool_dispatch` 固定可用；`tool_result_read` 只在
> `stable-proxy` 模式开启 `resultBudget` 时注册。

保存会立即生效，无需重启插件；下一次请求使用新的工具面，和手工改文件一样，这一次
前缀缓存会失效。

## 安全语义

- 稳定模式用 `tools.restrict()` 收窄 Agent 作用域的工具视图；注册表仍然注册全部工具。
- 单调 guard 拒绝直接调用延迟名字，只放行分发器拥有的嵌套执行树。
- `tool_dispatch` 带着原 agent、signal、root 调用标识和真实工具名重新进入原管线，
  因此审批、校验、超时和沙箱策略照常生效。

guard 是路由不变量，不替代审批或沙箱策略。

## 开发

```sh
pnpm install
pnpm run check          # typecheck、lint、测试、构建、publint
pnpm peers check
pnpm run cache-report <session-id>
```

测试里包含真实的 `AgentLoop` 请求断言：发现前后工具列表和系统文本必须逐字节一致。
测试边界与证据限制见[测试说明](./docs/testing.md)，设计见[架构](./docs/architecture.md)，
改动与发布规则见 [CONTRIBUTING](./CONTRIBUTING.md)。

## 许可证

[MIT](./LICENSE)
