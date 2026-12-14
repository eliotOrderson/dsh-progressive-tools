import type { SkillBindingConfig, ToolGroupConfig } from '../types/index.js'

export const DEFAULT_MODE = 'stable-proxy' as const
export const DEFAULT_TOOL_NAME = 'tool_search'
export const DEFAULT_DISPATCH_TOOL_NAME = 'tool_dispatch'
export const DEFAULT_MAX_RESULTS = 2
export const DEFAULT_ACTIVATION_GROUP_LIMIT = 1
export const DEFAULT_MAX_ACTIVE_GROUPS = 3
export const DEFAULT_MAX_ACTIVE_TOOL_TOKENS = 6_000
export const DEFAULT_RETENTION_TURNS = 6
export const DEFAULT_CHARACTERS_PER_TOKEN = 4
export const DEFAULT_REQUIRE_DISCOVERY = true
export const DEFAULT_STATUS_GRANTS_DISCOVERY = false
export const DEFAULT_DEFER_TOOL_GUIDANCE = true
export const DEFAULT_LEGACY_RESULTS = false
export const DEFAULT_MAX_RESULT_CHARACTERS = 12_000
export const DEFAULT_PROFILE = 'default' as const
export const DEFAULT_REPEAT_DEFINITIONS = 'compact' as const
export const DEFAULT_CAPABILITY_SUMMARY_CHARACTERS = 1_500
export const DEFAULT_RESULT_BUDGET = false
export const DEFAULT_RESULT_BUDGET_CHARACTERS = 8_000
export const DEFAULT_FAMILY_DISCOVERY = 'family' as const
export const DEFAULT_AUTOLOAD_MAX_TOOLS = 0
/** Exact names hidden from both the direct surface and the deferred catalog. */
export const DEFAULT_DISABLED_TOOLS: readonly string[] = []
/** Keep in sync with the bundle patch in `cordis.patch.yml`; a test enforces it. */
export const DEFAULT_ALWAYS_VISIBLE = [
  'read',
  'edit',
  'bash',
  'skill',
  'write',
  'web_search',
  'todo_write',
  'ask_user_question',
] as const

/**
 * Query-side term expansion. Chinese phrases map to the English vocabulary used
 * in tool definitions, and common English paraphrases map to the vocabulary
 * tool authors use. Applied to queries only, never to definitions.
 */
export const DEFAULT_QUERY_ALIASES: Readonly<Record<string, string>> = {
  打开: 'open navigate', 网页: 'page url web', 页面: 'page', 点击: 'click', 按钮: 'button',
  截屏: 'screenshot', 截个屏: 'screenshot', 截图: 'screenshot',
  输入框: 'input', 打字: 'type', 标签页: 'tab tabs', 标签: 'tab tab',
  窗口: 'window', 调大: 'resize', 读取: 'read', 文件: 'file files', 内容: 'content',
  新建: 'create new', 文件夹: 'directory folder dir', 搜索: 'search', 文件名: 'filename files',
  看看: 'check status', 状态: 'status', 提交: 'commit commits', 代码: 'code', 跑一下: 'run', 运行: 'run',
  测试: 'test tests', 查看: 'list view', 任务: 'task tasks', 看板: 'board boards',
  评论: 'comment comments', 移到: 'move', 待审核: 'review', 文档: 'document documents',
  转成: 'convert', 图片: 'image images', 网络: 'web', 等待: 'wait', 等一下: 'wait', 对方: 'agent agents',
  回复: 'reply replies', 列出: 'list', 未关闭: 'open', 问题: 'issue issues', 数据库: 'database',
  schedule: 'calendar event', appointment: 'event', meeting: 'event', call: 'event',
  deck: 'slides presentation', presentation: 'slides', spreadsheet: 'sheets',
  inbox: 'mail', email: 'mail', folder: 'directory', screenshot: 'image',
  website: 'page', navigate: 'open',
}

/** Terminal and long-task tools added by the optional coding profile when registered. */
export const CODING_PROFILE_PATTERNS = [
  'bash',
  'bash_*',
  'shell',
  'shell_*',
  'exec',
  'exec_*',
  'pwsh',
  'powershell',
  'terminal',
  'terminal_*',
  'process',
  'process_*',
  'await_shell',
  'wait_shell',
  'job_*',
] as const
export const DEFAULT_SKILL_BINDINGS: readonly SkillBindingConfig[] = []

export const DEFAULT_GROUPS: readonly ToolGroupConfig[] = [
  {
    id: 'browser',
    description: 'Interactive browser navigation, page inspection, clicks, forms, screenshots, and tabs.',
    aliases: ['browser', 'web page', '网页', '浏览器'],
    include: ['browser_*', 'navigate', 'click', 'screenshot', 'computer_*'],
  },
  {
    id: 'vision',
    description: 'Image understanding, OCR, comparison, annotation, and visual routing.',
    aliases: ['vision', 'image analysis', '图片', '视觉', '识图'],
    include: ['vision_*', 'ocr*', 'analyze_image*', 'compare_image*', 'describe_image*'],
  },
  {
    id: 'image-generation',
    description: 'Image generation and image editing.',
    aliases: ['image generation', 'generate image', '生图', '图片生成'],
    include: [
      'imagegen*',
      'image_gen*',
      'generate_image*',
      'edit_image*',
      'get_image_generation*',
      'cancel_image_generation*',
      'image_generation*',
    ],
  },
  {
    id: 'filesystem',
    description: 'Read, search, create, and edit files and directories.',
    aliases: ['files', 'filesystem', 'code editing', '文件', '代码编辑'],
    include: ['read', 'write', 'edit', 'glob', 'grep', 'read_file*', 'write_file*', 'list_dir*', 'search_file*', 'str_replace*', 'fs_*'],
  },
  {
    id: 'terminal',
    description: 'Shell commands, terminal sessions, jobs, and local process control.',
    aliases: ['terminal', 'shell', 'command', '终端', '命令行'],
    include: ['bash', 'pwsh', 'shell_*', 'terminal_*', 'exec_*', 'job_*'],
  },
  {
    id: 'web',
    description: 'Web search, HTTP fetching, and URL content retrieval.',
    aliases: ['web search', 'internet', 'http', '联网', '网页搜索'],
    include: ['web_*', 'http_*', 'fetch*', 'search_web*'],
  },
  {
    id: 'database',
    description: 'Database inspection, queries, migrations, and records.',
    aliases: ['database', 'sql', '数据库'],
    include: ['database_*', 'db_*', 'sql_*', 'query_*'],
  },
  {
    id: 'remote-ops',
    description: 'SSH, SFTP, tunnels, and remote host operations.',
    aliases: ['ssh', 'remote', 'server', '远程', '服务器'],
    include: ['ssh_*', 'sftp_*', 'tunnel_*', 'remote_*'],
  },
  {
    id: 'memory',
    description: 'Durable memory, recall, notes, and knowledge retrieval.',
    aliases: ['memory', 'recall', '记忆', '知识库'],
    include: ['memory_*', 'recall*', 'mneme_*', 'note_*'],
  },
  {
    id: 'workbench',
    description: 'Workspace workbench, artifacts, previews, and project utilities.',
    aliases: ['workbench', 'workspace', '工作台'],
    include: ['workbench_*', 'workspace_*', 'artifact_*', 'preview_*'],
  },
  {
    id: 'agent-teams',
    description: 'Team members, delegated tasks, messages, and coordination.',
    aliases: ['team', 'delegate', '协作', '团队', '子任务'],
    include: ['team_*', 'agent_team*', 'spawn_agent*', 'send_message*', 'followup_task*', 'wait_agent*', 'list_agent*'],
  },
  {
    id: 'subagents',
    description: 'Subagent spawning, continuation, inspection, and collection.',
    aliases: ['subagent', 'delegate', '子智能体', '委派'],
    include: ['subagent*', 'spawn*', 'fork_agent*', 'continue_agent*'],
  },
  {
    id: 'workflow',
    description: 'Workflow definitions, runs, schedules, and automation control.',
    aliases: ['workflow', 'automation', 'schedule', '工作流', '自动化'],
    include: ['workflow_*', 'schedule_*', 'automation_*', 'cron_*'],
  },
  {
    id: 'interface',
    description: 'Generated interface components, interactive artifacts, and structured UI.',
    aliases: ['interface', 'ui', '组件', '界面'],
    include: ['genui_*', 'ui_*', 'component_*'],
  },
]
