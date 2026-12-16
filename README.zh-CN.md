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
  <img src="docs/assets/tool-page.png" alt="插件在“插件”页里的管理界面：当前组合的全部工具及其状态" width="880">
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

启动后打开 **插件** 页，进入本插件自己的条目即可设置每个工具的状态。组合结果里应当只有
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

`tool_search` 也支持 `{"action":"status"}`，列出全部延迟家族及成员名。家族 id
与其唯一成员同名时只列出一行，因为家族行已经给出该成员名。默认只用于浏览，分发
没见过的名字仍需一次精确名搜索；希望即时放行的部署可以开启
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
字段；管理页保存时更新该行的 `alwaysVisible` 和 `disabledTools`，并保留行内其他键。家族规则只改善搜索，不改变稳定面：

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

打开 **插件**，进入本插件自己的条目。这个页面修改的是所有会话共用的全局配置；
它按 **已启用**、**按需** 和 **已禁用** 三组列出当前组合里的全部工具（包括 agent
preset 按 agent 挂载的工具）。每一行通过 profile 的配置编辑器写入 `alwaysVisible`
和 `disabledTools`：

- **已启用**：工具定义每轮请求都直接出现在工具面上，可直接调用。
- **按需**：进入按需目录；模型用 `tool_search` 发现，经 `tool_dispatch` 调用。
- **已禁用**：从所有模型可达路径移除；具体移除哪些路径、哪些工具可以禁用，见下。

按需的内置工具按功能分组，插件注入的工具按插件分组；已启用分区保持独立，
按需目录卡片同时收纳按需分组和已禁用子分区。目录卡、卡内的子分组和已禁用子分区
都可以独立展开或收起，目录卡和其中的子分组默认收起。目录卡头部的分类刻度显示按需
分组结构；页面顶部的三态分布条汇总当前视图里已启用、按需和已禁用工具的数量。

### 哪些工具可以禁用

页面里列出的工具，除了两类固定工具都可以禁用：

- `tool_search` 在两种模式下都是本插件的发现工具；`tool_dispatch` 和只在开启
  `resultBudget` 时注册的 `tool_result_read` 属于 `stable-proxy` 模式。它们必须
  保持可用，否则无法发现或调用其他工具；页面标为 **插件固定**。
- 在 live agent 自身作用域注册的工具无法被宿主隐藏，会保持直连；页面标为
  **agent 作用域** 并锁定状态控件。

Code Mode 的 `run_code` 是传输层而不是可选工具：页面不列出它，配置解析也会把它从
`disabledTools` 中剔除。

其余工具——DSH 内置、全局注册，以及 preset 或插件挂到上层作用域的工具——都可以
切到 **已禁用**；已启用和按需的行都能从同一个控件切换。开启 `autoloadMaxTools`
时，剩余工具由 autoload 接管，页面会锁定所有状态控件；想改状态就先关掉 autoload。
autoload 开着时禁用项仍然保持禁用。

### 禁用后是什么效果

禁用不只是从默认工具面移除。插件会把这个名字从以下路径全部拿掉：

- 每轮请求的顶层工具列表，模型收不到它的 schema；
- 按需目录，所以 `tool_search` 和 `tool_search action=status` 都不会返回它，
  按精确名搜索也一样；
- 生成的 Code Mode SDK 绑定，以及它的 `tool:<name>` 提示词引导段；
- 当它是某个家族的唯一成员时，能力摘要里该家族也会消失。

直接调用和 `tool_dispatch` 会像目录里没有这个名字一样失败；`stable-proxy` 模式下
路由 guard 还会拒绝禁用名，dynamic 模式则通过收窄后的视图隐藏它。禁用名单只存
精确名，优先级高于 `alwaysVisible` 通配符和
`autoloadMaxTools`，后两者都不能把它重新启用。禁用一个原本已启用的工具时，保存会
把它的精确名从 `alwaysVisible` 移除；如果它被通配符覆盖，页面会重写该通配符。
页面仍把这一行留在 **已禁用** 分组，方便以后恢复。只改禁用名单时复用已冻结的工具
面，首次装配后才注册的工具不会被提升；页面保存也会保留指向固定工具或 agent 作用域
工具的已有条目，因此一个 agent 的保存不会替另一个 agent 重新启用该工具。

这是模型可达性设置，不是卸载：工具定义仍注册在进程里，这个设置既不卸载它，也不是
授权边界；其他插件代码仍可走自己的程序化路径访问该定义。当前会话历史里已经出现过
的 schema 或搜索结果无法删除；禁用只保证从生效后的请求开始不再新增暴露、调用被拒，
新会话则完全不知道。保存在下一次请求生效、无需重启，并可能像其他组合变更一样一次性
重置 provider 前缀缓存。

## 为单个会话裁剪工具

右侧栏的 **工具裁剪** 入口按当前会话打开同一套三态列表。它先继承全局工具面，再叠加
单个工具的显式选择，不会修改全局配置；搜索和分组复用同一套逻辑，按需目录卡片
和其中的子分组与全局页一样默认收起，已禁用子分区则在卡片内独立折叠，所有改动
只作用于打开它的会话。搜索时目录卡、各分区和子分组的展开按钮会临时锁定，清空
搜索后恢复之前的展开状态。

- 按需工具和已禁用子分区收在目录卡里；顶部的三态分布条汇总当前已启用、按需和
  已禁用工具的数量。会话摘要行在完全继承全局配置时也保持占位，第一次改动不会把
  下面的列表往下推。
- **已启用**、**按需**、**已禁用** 的含义与上面相同，但只在这个会话内生效。会话
  可以延后一个被全局 autoload 提升的工具，也可以启用一个全局已禁用的工具；其他会话
  仍保持自己继承到的状态。
- 会话选择不能覆盖固定插件工具或 agent 作用域工具，这些行仍然锁定。工具状态之外的
  全局配置字段仍由全局配置控制。
- **恢复继承** 删除单个工具的会话选择，**全部恢复继承** 删除所有会话选择；未被单独
  设置的工具随后继续跟随全局配置。
- 选择以本插件拥有的记录保存在该会话日志里。会话 resume 后仍然生效，fork 出的新会话
  会继承 fork 时已有的选择；其他会话看不到这些选择。移除插件后记录保持惰性，会话
  回退到全局配置。
- 搜索使用与 `tool_search` 相同的排序，有查询时自动展开命中的分组；清空搜索后回到
  分组列表。
- 会话选择在下次准备该会话工具面时生效。和全局改动一样，它可能让该会话的 provider
  前缀缓存重置一次，但不会改变其他会话的前缀。

如果已保存的选择指向当前会话里固定或已不可用的工具，页面会提示数量，但不把这些行
混进列表；**全部恢复继承** 可以清除它们。上面的可达性说明在这里同样适用：会话选择
不是授权边界，已经进入对话历史的 schema 或搜索结果也无法删除。

## 安全语义

- 稳定模式用 `tools.restrict()` 收窄 Agent 作用域的工具视图；注册表仍然注册全部工具。
- `disabledTools` 同时移出直连面、按需目录、能力摘要和该工具的提示词引导段；单调 guard
  也拒绝直接调用禁用名字。固定工具和 agent 作用域工具除外。
- 会话选择以同样的规则只覆盖单个 agent，保存在会话日志里；它不能修改全局配置、
  其他会话，或固定工具和 agent 作用域工具。
- 单调 guard 拒绝直接调用延迟名字，只放行分发器拥有的嵌套执行树。
- `tool_dispatch` 带着原 agent、signal、root 调用标识和真实工具名重新进入原管线，
  因此审批、校验、超时和沙箱策略照常生效。它还会把内层调用记录成宿主只写日志的
  `tool/ptc-dispatch-start` 与 `tool/ptc-dispatch` 事件对，让依赖嵌套调用重建的客户端
  视图（例如延迟调用的计划预览和图片卡片）能找回内层目标，同时不向模型历史增加事件。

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
