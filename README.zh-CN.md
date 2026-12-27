<div align="center">
  <img src="./assets/icon.svg" width="80" height="80" alt="DSH Progressive Tools 图标">
  <h1>DSH Progressive Tools</h1>
  <p><strong>让请求前缀保持小且逐字节稳定，其余工具按需发现。</strong></p>
  <p>
    <a href="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml"><img src="https://github.com/eliotOrderson/dsh-progressive-tools/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./package.json"><img src="https://img.shields.io/github/package-json/v/eliotOrderson/dsh-progressive-tools" alt="版本"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="许可证"></a>
    <img src="https://img.shields.io/badge/host-0.3.0--rc.4%20%7C%200.3.0--rc.5-blue.svg" alt="宿主 0.3.0-rc.4 或 0.3.0-rc.5">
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
`https://github.com/eliotOrderson/dsh-progressive-tools/releases/download/v0.13.2/mr.robot-dsh-progressive-tools-0.13.2.tgz`。

**从源码 checkout 安装（开发）。**

```sh
pnpm install && pnpm run build
dsh plugin --profile web add link:$PWD
dsh --profile web --dump-config | grep dsh-progressive-tools
dsh web
```

`@mr.robot/dsh-progressive-tools` 尚未发布到 npm。旧的
`@everclear077/dsh-progressive-tools` 停在 `0.6.0`，适配宿主 `0.1.7-rc.2`。
要求 Node.js `^24.22.3` 或 `>=26.13.1`，宿主 `0.3.0-rc.4` 或 `0.3.0-rc.5`
及其匹配的 core peer 版本，并使用 native root 工具注册表；PTC root 注册表不受支持，因为它
的 bindings 没有通过 `ctx.tools` 暴露。无作用域的 npm 名
`dsh-progressive-tools` 属于其他账号。

启动后打开 **插件** 页，进入本插件自己的条目即可设置每个工具的状态。组合结果里应只有一行
`dsh-progressive-tools`，上面的 dump 命令可以确认。

默认的 `mode: [stable-proxy, native-call]` 需要应用
[`patches/@deepseek-ai__dsh-tools.stable-direct.patch`](./patches/@deepseek-ai__dsh-tools.stable-direct.patch)：
补丁按精确的 DSH/dsh-tools 版本对选择，目前同时覆盖 `0.3.0-rc.4` 和 `0.3.0-rc.5`；
插件的 `engines.dsh` 与 core peer 范围也覆盖这两个宿主版本。这两个宿主都没有暴露直调准入 API。补丁已随插件包发布，不需要单独下载。缺少当前直调准入契约且
`autoPatchHost` 为 true（默认）时，插件会在加载时自动应用补丁，随后要求重启 DSH；重启后直调才会加载。把
`mode: [stable-proxy]` 可回退到仅分发方案，该方案不需要宿主补丁。

把 `autoPatchHost` 设为 false 可关闭自动修改，改为在本仓库手动应用：

```sh
pnpm run patch:host
pnpm run patch:host -- --dry-run
pnpm run patch:host -- --root /path/to/@deepseek-ai/dsh
```

脚本是纯 Node 实现，不依赖外部 `patch` 命令。它按 `--root`、`DSH_ROOT`、`DSH_INSTALL_DIR`、`@deepseek-ai/dsh` 模块解析、旧版
`$DSH_HOME`（默认 `~/.dsh`）`profiles/node_modules` 层的顺序定位宿主，检查 DSH/dsh-tools 版本对，备份被修改的文件，应用并验证补丁。成功后重启 DSH。
它用原子替换写入文件，并拒绝符号链接目标或解析到包外的目标。

自动路径和手动脚本都会在被修改的包内创建隐藏的 `.stable-direct-backup-*` 目录，按原相对路径保存原始文件。手动脚本会输出 `Backup: <path>`；自动路径会在重启错误中给出同一路径。要回滚，把这些文件复制回宿主包并重启 DSH。

0.13.0 及更早版本打过补丁的宿主会自动迁移：两条路径都会反向应用随包附带的旧补丁，用还原出的原始文件验证当前补丁可干净应用，备份这些原始文件，再写入当前契约。迁移后重启一次 DSH 即可。只有无法匹配任何随包旧补丁的宿主才需要按上面的步骤手工恢复。

运行时插件直接从 DSH 自己的 profile `installAnchor` 取得正在运行的宿主路径。即使同时在 Linux、macOS 或 Windows 上装有多个 DSH，也能精确命中当前实例，不需要 `DSH_ROOT`，也不需要共享的 `profiles/node_modules` 层。该上下文不可用时，再回退到 `DSH_INSTALL_DIR`、通过宿主模块加载器解析 `@deepseek-ai/dsh`，以及旧版共享层。自动路径仍需要一次重启；如果宿主已经暴露当前准入契约，插件不会重复写入；旧补丁宿主会自动迁移到当前契约。

## 解决什么问题

每个可见工具定义都会在每次请求里消耗输入 token，而中途修改工具列表会降低上下文缓存复用。渐进式披露需要同时满足两点：首请求足够小，后续请求的工具与系统前缀逐字节稳定。默认的 `mode: [stable-proxy, native-call]` 同时启用两种模式，合起来复现此前的 hybrid 行为并提供这个契约；设为 `mode: [stable-proxy]` 可回退到仅分发方案：

<p align="center">
  <img src="docs/assets/stable-proxy-flow.zh-CN.png" alt="stable-proxy 流程：完整注册表留在进程内存，拆成可搜索目录和冻结请求面；三条路径分别直达原有管线、搜索后分发，或被单调 guard 拒绝" width="920">
</p>

*图中为仅分发的 `stable-proxy` 备选流程；直调沿用同一冻结工具面，同时也可以通过 `tool_dispatch` 调用。*

搜索只改变对话历史，不改变顶层工具列表。被选中的真实工具仍然经过审批、guard、参数校验、超时包装、结果策略、延迟上下文和取消。默认工具面保留日常调用 —— `read`、`write`、`edit`、`bash`、`web_search`、`todo_write`、`skill` 和 `ask_user_question` —— 因为为它们做一次“搜索再分发”比直接携带 schema 更贵。

## 使用

默认的 `mode: [stable-proxy, native-call]` 下，可见面包含 `tool_search`、`tool_dispatch`、组合中实际存在的 `alwaysVisible` 工具，以及当前工具模式所需的 Code Mode 传输工具；其余全部延迟。被按 Agent 门控的注册表隐藏的工具（例如按 provider 就绪状态门控的工具）会在下一次准备时退出目录，即使宿主没有发出 `tools/change`；它重新可用后会再次可搜索。这种成员变化可能让系统提示词中的延迟工具名列表变化一次，但不会增加顶层声明。`mode: [stable-proxy]` 仍是仅分发的备选方案，只是不开放直调。发现用任务描述查询：

```json
{ "query": "浏览器页面操作" }
```

系统提示词会列出延迟工具名。搜索结果是紧凑纯文本，一行一个签名；家族行、标记图例和参数描述默认不显示，由调用参数决定。

```text
wait_agent(timeout_ms?: integer) — Wait for input at your next step, including agent messages. Pending input is delivered later.
send_message(agent: string, message: string) — Send a message to an agent. Returns delivery confirmation.
```

`?` 表示可选参数，枚举渲染成 `"a" | "b"`。已在会话中展示过的定义，重复搜索只返回签名。复杂参数树会展开为缩进的 `path: type` 行，而不是 JSON。`tool_schema: true` 对已出现过的定义重新返回完整定义，并给每一行补上参数描述；`family: true` 显示家族行和标记图例。两者默认都是 false。canonical 值仍是 JSON，供程序和 resume 使用。搜索结果只是追加的历史内容，永远不向顶层请求添加原生定义。

`tool_dispatch` 在两种模式下都可用：精确名字放在 `tool`，目标参数放在 `arguments`；目标没有参数时省略 `arguments`：

```json
{ "tool": "browser_open", "arguments": { "url": "https://example.com" } }
```

### 直接调用

`mode: [stable-proxy, native-call]` 是默认模式，保留 `tool_dispatch`；系统提示词会列出延迟工具名，但不加载它们的 schema。若宿主缺少直调准入 API，插件会自动应用随包补丁，随后要求重启 DSH。模型在下一步直接调用已加载的完整匹配，或通过 `tool_dispatch` 执行；顶层工具列表保持不变，系统提示词保持缓存稳定，也不需要供应方的延迟工具协议。`name-only` 家族成员仍需一次精确名搜索才能直调，但发现后即可分发。已禁用工具继续被拒绝，Skill 绑定的工具按其 Skill 契约调用。不支持在同一步内发现并直接调用。完整宿主要求和选项见[配置](./docs/configuration.md#direct-calls)。

这不是 DSH 原生的 `tool-addition` 流程，而是夺舍式执行准入：模型没有获得新的顶层工具声明，宿主在执行时放行已经加载的名称。原生 `tool-addition` 会改变有效工具集合，并由 DSH 在 developer message 中追加 `tool-addition` 记录。`mode: [stable-proxy]` 可回退到仅分发方案。

| | `mode: [stable-proxy, native-call]`（默认） | DSH 原生 `tool-addition` |
| --- | --- | --- |
| 请求中的工具声明 | 保持不变 | 随有效工具集合变化 |
| 系统提示词 | 列出延迟工具名；定义不进入请求 | 该协议改变声明，而不是注入名字清单 |
| 激活方式 | `tool_search` 返回 schema；宿主放行已加载名称 | DSH 追加 `tool-addition`；支持该能力的 provider 通过 `deferLoading` 激活声明中的工具 |
| 执行方式 | 模型未声明该工具，宿主放行执行 | 工具真正进入声明并由模型正常调用 |
| 宿主补丁 | 需要（`ToolsService.setInjected`） | 不需要 |
| 稳定前缀 | 顶层工具和系统文本逐字节不变 | 声明会变化；缓存效果取决于 provider 的 `toolUpdate` 支持 |

## 实测影响

下表的对比是同一本地 profile 中 100 个可比轮次，插件**关闭**（宿主每轮发送全部 71 个定义）与该次基准使用的 9 定义默认面：

| 指标 | 插件关闭 | 插件开启 | 变化 |
| --- | ---: | ---: | ---: |
| 每请求可见工具 | 71 | 9 | −87% |
| 未缓存输入 token | 130,122 | 155,823 | +20% |
| 输出 token | 28,532 | 24,418 | −14% |
| 缓存读 token | 3,133,428 | 663,687 | −79% |
| 平均延迟 | 45.2 s | 20.9 s | −54% |

家族展开和“名字不存在”探测会因为发现结果进入历史而增加未缓存输入。合计 token 量不是供应商账单，`omittedDefinitionTokens` 只是估算，不是净节省。用自己的 profile 复测：`pnpm run cache-report <session-id>` 会读取真实会话日志，报告每一步的缓存命中以及所有请求头变化。

## 配置

默认配置行随 bundle patch 提供；profile 的 `cordis.patch.yml` 在这一层之后应用：

```yaml
- id: dsh-progressive-tools
  config:
    mode: [stable-proxy, native-call]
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
- **按需**：进入按需目录；模型用 `tool_search` 发现，默认下一步可直接调用或经 `tool_dispatch` 调用；`mode: [stable-proxy]` 下只能经 `tool_dispatch` 调用。
- **已禁用**：从所有模型可达路径移除。

分区上方有搜索框，用与会话页相同的引擎按名称、描述、分组别名和中文词过滤并排序全部工具；查询期间分区锁定展开，清空查询后恢复原有折叠状态。

按需的内置工具按功能分组，插件注入的工具按插件分组；按需目录卡片同时收纳按需分组和已禁用子分区，目录卡和其中的子分组默认收起，可以独立展开。`tool_search` 和插件传输工具属于固定项；在 live agent 自身作用域注册的工具保持锁定，页面会标出这两类。禁用会把这个名字从直连面、按需目录、Code Mode 绑定、提示词引导和延迟工具名单中移除；它是模型可达性设置，不是卸载，也不是授权边界。保存、autoload、通配符与忽略条目的完整规则见[配置参考](./docs/configuration.md#tool-states-and-plugin-page)。

## 为单个会话裁剪工具

打开一个会话，点击右侧栏的 **工具裁剪**。页面先继承全局工具面，再叠加单个工具的显式选择；这里不会修改全局配置，也不影响其他会话。

<p align="center">
  <img src="docs/assets/session-tools.png" alt="右侧栏的“工具裁剪”页面：仅当前会话生效的覆盖项、三态控件、会话级统计与按需目录卡片" width="560">
</p>

*右侧栏的会话级工具页；此截图使用中文界面，展示仅当前会话启用一个按需工具、禁用一个全局已启用工具的状态。*

页面复用全局页的搜索与分组。会话可以启用、延迟或禁用可编辑工具；固定插件工具和 agent 作用域工具保持锁定。**恢复继承**删除单个选择，**全部恢复继承**删除全部选择。选择以本插件拥有的记录保存在该会话日志里，resume 后仍生效，fork 时会复制，移除插件后保持惰性。选择在下次准备该会话工具面时生效，并可能让该会话前缀缓存重置一次。保留名与搜索行为见[按会话选择](./docs/configuration.md#per-session-tool-choices)。

## 安全语义

- 冻结工具面用 `tools.restrict()` 收窄 Agent 作用域的工具视图；注册表仍持有全部工具定义。
- 单调路由 guard 拒绝隐藏名字的直接调用。`mode: [stable-proxy, native-call]` 只放行经搜索加载或 Skill 绑定的名字，这些名字通过宿主按 agent 维护的准入集；各模式均可用的分发器只放行分发器拥有的嵌套调用。`tool_dispatch` 带着原 agent、signal、root 调用标识和真实工具名重新进入原管线，因此审批、校验、超时和沙箱策略照常生效。
- 禁用与会话选择都是模型可达性设置，不是授权边界。已经进入对话历史的 schema 或搜索结果无法删除。

完整不变量见[需求](./docs/requirements.md#invariants)；嵌套宿主分发记录与客户端重建见[架构](./docs/architecture.md#dispatch)。

## 开发

运行 `pnpm install`、`pnpm run check` 和 `pnpm peers check`；改动与发布规则见 [CONTRIBUTING](./CONTRIBUTING.md)，测试边界与证据限制见[测试说明](./docs/testing.md)。

## 许可证

[MIT](./LICENSE)
