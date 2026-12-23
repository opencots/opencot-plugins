# OpenCoT Plugins

## 会话中的工具记录 · Agent v0.9.55

`lib/reader-contract.mjs` 提供与 Agent 同步的 `toolEvidence(events, project)`。宿主用它把一次任务的工具调用整理为可显示的名称、结果和可选项目路径。每次最多显示 24 条，完整记录仍在任务回执中。参数、命令正文、工具返回的原文和绝对路径不进入摘要。

只有宿主确认属于当前项目的读取记录才可以提供相对路径，打开文件还需由本机 Agent 重新核对实例、会话、任务和当前工作目录。插件不需要生成 HTML 或接触桌宠的 WebView2。

## 项目目录意图 · Agent v0.9.54

`lib/folder-intent.mjs` 与 Agent 共享纯文本解析函数 `folderIntent(text)`，供适配器区分目录申请与普通文本。结果仅描述意图，不授予文件权限。不要由插件执行目录操作、代替用户确认或自行拼接项目上下文。

只有本机主人才可列出路径、按名定位、绑定和解除绑定。已登记的主人私聊可以提交添加或新建申请，由本机在设置页核对。私聊中的「并使用」不会影响任何本机会话。会话、实例、路径和文件身份均由 Agent 校验。

## 本地指令记录 · Agent v0.9.53

`lib/command-turn.mjs` 定义宿主侧展示格式。`commandTurn(prompt, result)` 选取指令类别、用户文字和回复。`commandMessages(row, handle)` 按历史游标的倒序生成两条角色消息。宿主提供受实例和会话限制的标识。插件不持有本机会话库，也不能写入其他会话。

连接插件的指令和回复会保留在主人对话中，扫码、短期授权码、确认凭据和设备操作草稿不作为消息字段保存。请勿把凭据拼进回复正文。重新查看旧消息不会触发插件操作。使用 `node --test test/command-turn.test.mjs` 核对格式。

## 主人记忆 · Agent v0.9.52

反馈识别与 Agent 使用相同规则。`memoryTopics(text)` 支持简明回答、分步说明、举例和标明日期来源。`feedbackCue(text)` 提取简短的偏好及纠正线索。两者均为纯函数，不读取聊天记录、不保存内容、不作身份判断。只有宿主可依据多次独立的本机发言生成待审核建议。插件不接收本机历史记忆。主人私聊中的回忆请求由宿主按当前绑定、私聊会话及已发送状态筛选话题，不能查看其他渠道或本机原话。

## 主人记忆 · Agent v0.9.51

`lib/memory-signal.mjs` 提供无需网络或存储的 `memorySignal(text)` 与 `memoryTopics(text)`。前者返回类别、主题、值及是否需要核对，后者只返回预定义话题。两者都不能判断消息发送者的身份。

插件仍走既有收发协议，发送原始消息信封。Agent 内置同版本规则，在内核核验绑定、私聊来源和会话后决定是否保存。群消息、未验证的来源和普通适配器无权写主人档案。请勿把记忆内容写入插件日志、回执或公开资料。用 `node --test test/memory-signal.test.mjs` 验证规则。

## 渠道会话 · Agent v0.9.48

[渠道会话协议](lib/channel-history.mjs)供本机宿主生成按实例、绑定、私聊或群组和话题隔离的会话标识，过滤审批码，校验直接回复并生成幂等投递编号。插件继续使用原来的收发协议，不能指定 Web 回复的目标。宿主从已验证的来信中获取投递地址。配对适配器仅能向原会话投递，不能审批或授权工作目录。详见 [Agent 渠道会话](https://github.com/opencots/opencot-agent/blob/main/docs/conversations-v37.md#渠道会话)。

## 审批回执 · Agent v0.9.44

主人拒绝、暂存或审批超时后，主机将已提交的决定标为本轮终止。Agent 内核直接保存回执，跳过本轮剩余工具。[回复解析](lib/owner-reply.mjs)与这个步骤分开。插件不能从聊天正文构造审批权限，也不能通过返回数据触发新的授权。

## 主人私聊审批 · Agent v0.9.43

[审批消息与回复格式](lib/owner-reply.mjs)由 Agent 和插件仓共用。飞书 1.1.2 只从私聊文本事件读取原生引用编号，作为投递路由元数据传递。引用已送达的具体申请，回复「同意」或「拒绝」。没有可靠引用关系时按单次编号答复。启用旧版飞书插件的实例需要在本机插件管理里更新后才能使用引用回复。

解析一条消息不会授予任何权限。Agent 重新核对实例、本人绑定、私聊、送达回执、待办和时限。群聊和外部配对适配器不接受这类请求。首选私聊默认为关闭，启用方式见 [Agent 主人设置](https://github.com/opencots/opencot-agent/blob/v0.9.43/docs/conversations-v37.md#主人设置与审批)。

## 网页会话与渠道状态 · Agent v0.9.37

从 Agent v0.9.40 开始，[澄清问题](lib/chat-question.mjs)支持 2 至 6 个纯文本选项。选项可填入普通聊天草稿，不能转成工具调用、审批或渠道投递。格式错误时按原文显示。

[会话来源](lib/conversation-sources.mjs)只为本机控制台展示已安装渠道的名称、连接状态、排队和待核对数量。跨实例冲突时隐藏计数。渠道消息、投递地址、用户标识和审批权限都留在各自的渠道中。插件不读取网页或桌宠草稿。[字段边界测试](test/conversation-sources.test.mjs)随插件测试一起运行。构建步骤与桌宠主题相同。

## 原生桌宠主题 · Agent v0.9.37

[主题示例](examples/pets/themes.json)为五只原生蚂蚁桌宠指定显示名称和强调色。格式为 `opencot.pets/1`。每个角色使用一个固定 id、1 至 12 个字母或数字组成的名称和一组十六进制 RGB 颜色。使用 `node --test test/pet-themes.test.mjs` 核对格式。两仓相邻时执行 `node scripts/index.mjs --bundle` 生成 Agent 内置清单，重新编译安装包后生效。

清单不能注册脚本或请求运行权限。四只手、两只脚的蚂蚁形象（上面一对手招手或托腮，下面一对手自然垂在两侧）和动画由 Windows 原生托盘提供，聊天、模型和审批权限由对应实例处理。桌宠可以分别开启，详见 [Agent 使用指南](https://github.com/opencots/opencot-agent/blob/v0.9.37/docs/pets-v33.md)。

## 信使受管客户端 1.0.0

Agent v0.9.30 在插件市场支持单独审阅、安装和管理[信使受管客户端](docs/managed-client.md)。可检查运行身份、依赖和心跳，停止后保留本机配置，升级首次启动失败可回退。运行 `node scripts/managed.mjs` 可离线复核摘要。独立声明和可执行代码分别授权。

## 临时浏览器 1.2.0

配合 Agent v0.9.28 使用[多标签、语义定位和回执核对](docs/browser-v28.md)。本机工作流可以明确授权单个只读登录步骤。已有安装需要在插件页更新浏览器插件。每次操作使用新建的隔离会话。

## 隔离运行和自动评测

Agent v0.9.25 支持在无网络、无主机目录挂载的临时容器运行[日志计数脚本](examples/isolated-report/report.mjs)，并通过[评测工具](scripts/evaluate.mjs)按合成样例检查执行引擎。[登记、试运行与自动化步骤](docs/engines-v25.md)

## 本地 MCP 示例

Agent v0.9.23 可以单独登记 [MCP 行统计工具](examples/mcp-echo/server.mjs)。它是一个无第三方依赖的单文件 stdio 服务。请先审查代码，再按[登记、试用和移除步骤](https://github.com/opencots/opencot-agent/blob/main/docs/mcp-v23.md)操作。插件市场不会自动下载或启动此示例。

面向 OpenCoT Agent 和桌面端的插件目录与渠道协议草案。第一个示例用本机子进程模拟一条私聊，演示如何收消息、回复、确认投递，并识别重复事件。

**[OpenCoT Agent v0.9.23](https://github.com/opencots/opencot-agent/releases/tag/v0.9.23)** 支持本目录中的官方适配器和独立签名插件。桌面独立模式尚未直接接入本仓。原始 NDJSON 示例仍可离线运行。正式适配器使用独立的 Node IPC 进程接口。

## 独立双向渠道

通过[渠道 SDK](docs/channel-sdk.md) 在外部进程接收主人的平台私聊、提交给模型、领取并确认回复。安装签名渠道声明后，还须在本机 CLI 绑定主人和私聊 ID 并单独启用。可以参考[信使客户端](examples/courier/client.mjs)实现新的平台连接，无需改动 Agent 内核。客户端代码需独立审查和运行。

## 独立签名插件

用 `opencot-agent plugin catalog` 查看示例，`opencot-agent plugin review github:opencots/opencot-plugins` 检查本地清单整理工具。网络受限时可用 `opencot-agent plugin review builtin:tidy-notes` 预览。独立插件支持本机文本处理、无工具的模型技能和主人确认后发送的渠道模板。

第三方作者可使用[开发指南与签名 SDK](docs/signed-plugins.md) 将插件放在自己的公开仓库，直接按提交、标签或分支安装，无需改动 Agent 的内置清单。核对作者指纹、权限和全部步骤后再启用。公开示例还包括[简报复核](examples/brief/opencot.plugin.json)和[回环清单](examples/summary-channel/opencot.plugin.json)。

## 官方适配器

Agent v0.9.18 按会话调度，同一渠道的不同群聊和话题可并行处理。已安装的飞书适配器可在本机执行 `opencot-agent plugin update feishu` 升级到 1.1.1。新版只在获取发送凭据失败、正文尚未提交时返回[可重试结果](docs/adapters.md#调度与回执)。超时或丢失回执仍需核实送达情况。

## 私有记忆与技能分享

Agent v0.9.18 在主机内维护[五层记忆](https://github.com/opencots/opencot-agent/blob/v0.9.18/README.md#五层记忆)。渠道插件不需要访问记忆文件。请只分享已审阅的技能目标与步骤，导出前检查其中是否有客户信息、项目细节或敏感数据。请勿将用户画像、会话日志、私有记忆目录、节点凭据或 SQLite 数据库加入本仓。

## 电脑技能示例

[desktop-skills](desktop-skills/) 收录 Agent v0.9.15 的三份可移植示例。打开本机 Web 控制台「电脑调度 → 技能库 → 内置示例」，也可以在「导入」粘贴对应 JSON。导入后默认停用。

| 示例 | 单独授权的内容 |
| --- | --- |
| [每周报表摘要](desktop-skills/weekly-report.json) | 接收模型和本机工作区文本。每周五 17 点的计划使用 `0 17 * * 5`，时区选 `Asia/Shanghai` |
| [阅读公开网页](desktop-skills/public-page.json) | 启用浏览器插件，确认固定公开网址。修改网址后另存为新版本 |
| [收取工作区成果](desktop-skills/collect-file.json) | 指定允许读取的文件，按需允许附件或正文回传 |

每份示例包含 `spec` 和按 UTF-8 计算的 `SHA-256(JSON.stringify(spec))`。修改后用 Agent 再次导出。提交前核对没有私人资料、设备路径、凭据、权限和可执行脚本。摘要用于核对版本，不能证明来源。每个执行端须对相同版本单独授权。在本仓运行 `node scripts/index.mjs` 更新目录。开发时可附加 `--bundle` 同步到同级 Agent 源码。

## 技能目录

[skills](skills) 包含周报整理和需求评审两个可安装示例。技能只包含提示词和元数据，由 [lib/skill.mjs](lib/skill.mjs) 校验。每个文件名与技能 ID 对应，示例和 1 至 5 个步骤必填。首步必须引用 `{{input}}`，后续可引用 `{{previous}}`。不允许执行脚本或声明额外权限。使用 `node scripts/index.mjs` 生成目录，提交前执行 `node --test`。在相邻的 Agent 开发仓库中同步内置目录可加 `--bundle`。

在本机 Agent 的「插件与渠道 → 技能与协作」审查、安装和启用。对话安装需选择「本次执行任务」并批准本次申请。同步目录能发现新技能。新增宿主启动的官方工作进程需要显式支持。独立私聊进程使用上述渠道 SDK。

## 在 Agent 中使用

在本机 Web 控制台打开「插件与渠道」，或在已启动的 Agent 上运行以下命令。

```sh
opencot-agent plugin refresh
opencot-agent plugin list
opencot-agent plugin install feishu
```

v0.9.47 起可以在本机网页或桌宠说“帮我连一下微信”“接入钉钉”或“安装浏览器插件”。宿主按目录展示一次性确认卡片，授权后安装、配置和检查插件进程。微信使用扫码登录，其他平台使用专用凭据表单。手工安装后也可通过本机界面填写凭据和主人 ID，再启用插件。各平台前置条件、操作范围和限制详见 [Agent 渠道说明](https://github.com/opencots/opencot-agent/blob/main/docs/channel-setup.md)。

| ID | 功能 |
| --- | --- |
| adapter-telegram | 独立 Telegram Bot 私聊，仅收发主人的文本消息，与内置审批机器人分开 |
| loopback | 离线收发测试 |
| feishu | 飞书长连接、私聊、指定群聊、话题、附件、卡片、文档、多维表格、日历及媒体识别 |
| wechat | 微信 iLink 私聊，支持宿主扫码配置或已有凭据 |
| wecom | 企业微信智能机器人 WebSocket |
| dingtalk | 钉钉 Stream 消息和会话回复 |
| search | Wikipedia 和 GitHub 搜索 |
| browser | 独立无头 Chrome 或 Edge 阅读、同源交互、截图、文件传输和本机音频解码 |
| tools | 本地 JSON、字数和 SHA-256 |
| computer | 需 Agent v0.9.12 或更高版本。通过 [NOCA](https://github.com/NVIDIA/NOCA/releases/tag/v0.0.1) 预览和操作本机授权窗口，控制器需另行下载 |

四个外部平台均为预览适配器，使用模拟事件做协议测试，尚未以真实账号验证生产收发。Telegram 由 Agent 内置。生产适配器的 [IPC 协议与发布流程](docs/adapters.md) 与 [早期独立回环草案](docs/channel-v1.md) 分开维护。

## 一分钟试用

需要 Git 和 Node.js 22.16 或更新版本。克隆后不需要安装依赖、配置密钥或启动 Electron。示例和测试均可离线运行。

```sh
git clone https://github.com/opencots/opencot-plugins.git
cd opencot-plugins
node scripts/catalog.mjs
node scripts/demo.mjs
node --test
```

演示程序用模拟用户发送两次相同事件。宿主第一次回复，第二次跳过。输出如下。

```text
Ready · opencot.channel/1-draft
Received · 你好，OpenCoT 👋
Delivered · local-1
Duplicate ignored · event-1
```

## 仓库导航

| 入口 | 用途 |
| --- | --- |
| [目录](registry.json) | `examples` 只列源码示例，`plugins` 预留给可安装版本 |
| [渠道协议](docs/channel-v1.md) | 进程通信、收发格式、去重、投递回执和权限边界 |
| [回环示例](examples/loopback/index.mjs) · [清单](examples/loopback/plugin.json) | 用标准输入输出模拟消息平台 |
| [模拟宿主](scripts/demo.mjs) | 启动固定示例并校验响应 |
| [协议校验](lib/channel.mjs) · [分帧](lib/ndjson.mjs) | 限制消息格式、字段和字节数 |
| [测试](test) | 验证目录、跨会话标识、重试和错误处理 |

## 开发渠道

渠道负责连接平台、接收事件和发送回复。宿主负责确定消息来源、验证主人身份、选择会话、维护队列和作出权限决定。示例中的测试输入只供本地联调。

1. 从 [回环示例](examples/loopback) 了解进程约定。保留消息和回执格式，将模拟平台替换为实际平台的收发逻辑。
2. 记录平台的消息 ID 作用域、重试规则、身份验证方式和所需权限。不要把密钥、会话导出或真实聊天记录放进仓库。
3. 用模拟数据覆盖断线、重复事件、回执丢失和切换绑定。运行 `node --test` 检查现有行为。
4. 以拉取请求提交协议或示例变更。当前目录检查器只接受不申请权限的本地示例。生产渠道需要宿主支持和独立的发布审核。

目录检查器只读取元数据。运行示例时使用与当前用户相同的系统权限，请先审阅代码。

## License

[MIT](LICENSE)
