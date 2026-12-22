# 官方适配器 IPC v1

[注册表](../registry.json) 的 `adapters` 数组包含单独发版的 Node 模块。每个版本由 `plugins/<id>.mjs` 和 `plugins/worker.mjs` 组成，宿主校验两个文件的 SHA-256 后在独立目录中将入口命名为 `plugin.mjs`。原有 `plugins` 数组专供桌面市场归档，`examples` 保留给早期的离线协议示例。两者均不作为 Agent 的可执行入口。

## 约定

宿主通过 Node IPC 与子进程交换对象。每个子进程只收到自身的连接凭据和必要的运行环境，不会收到模型密钥、主人名单或内核控制句柄。适配器必须调用 `run(factory)` 注册实现。参考 [运行时](../plugins/worker.mjs) 和 [本地回环](../plugins/loopback.mjs)。

| 方向 | 消息 | 处理 |
| --- | --- | --- |
| 宿主到插件 | start | 交付 config 和上次持久化的 cursor |
| 插件到宿主 | ready | 插件已初始化，可开始接收命令 |
| 插件到宿主 | inbound | 提交事件、请求 ID 及平台回复所需的私有 route |
| 宿主到插件 | accepted | 宿主已处理该事件，可以确认平台回调。未授权的消息会被丢弃 |
| 插件到宿主 | cursor | 长轮询批次处理完成后保存消费进度 |
| 宿主到插件 | send | 交付目标会话、正文、稳定的投递编号和 route |
| 宿主到插件 | tool、download、inject | 工具操作、飞书附件下载、仅回环可用的模拟收件 |
| 宿主到插件 | flow、pcm | 浏览器 1.1.0 的同源交互与空白页离线音频解码。文件内容由宿主核对后传入 |
| 宿主到插件 | office | 飞书 1.1.0 的文档、表格、日历、媒体与卡片请求。收件会话由宿主限定 |
| 插件到宿主 | result、failure | 按请求 ID 返回回执、结果或不含密钥的失败状态 |

入站消息示例：

```json
{"messageId":"m1","conversationId":"c1","conversationKind":"dm","senderId":"user1","topic":"","text":"你好"}
```

群聊将 conversationKind 设为 group，topic 存平台话题 ID。宿主按当前绑定找到主人，Rust 内核检查消息来源和允许的群，再分配会话和运行标识。消息中不得传入 isOwner、审批或会话控制字段。回执丢失后由用户核对，不盲目重发。子进程分离有助于限制故障影响，但不能替代操作系统级隔离。

## 调度与回执

Agent v0.9.18 可以对不同会话并发提交操作。每个 `result` 或 `failure` 必须使用原 IPC 请求的 `id`，不可用返回顺序关联请求。同一普通会话按顺序执行。主动通知和审批转交通知独立调度，可能先于较早的聊天回复送达。插件不得自行推断身份、提升优先级或拼接其他会话内容。

每段正文都有稳定的 `deliveryId`。重试时 IPC 请求的 `id` 会改变，`deliveryId` 保持不变。请勿在插件内盲目重发。

| send 结果 | 宿主处理 |
| --- | --- |
| 非空字符串 | 已收到对应分段的投递回执 |
| 飞书 1.1.1 的 `{"undelivered":"authorization"}` | 仅表示获取发送凭据时失败，适配器尚未向消息接口发起提交。允许宿主有限退避重试 |
| 发送超时、进程退出、缺失或其他回执、failure | 结果不明，由主人核实后决定是否重发 |

该对象只适用于飞书文本消息。旧版 Agent 会把它作为结果不明处理。飞书一旦开始请求消息接口，任何错误均不能转换成该对象。发送卡片、文件、桌面操作和其他有副作用的工具没有自动重试。

## 电脑适配器

`computer` 要求宿主支持专用 IPC。常规 `tool` 入口不可调用。用户在本机选择窗口，宿主负责确认分享、单次动作审批、过期检查、状态复核和接管。凭据只由宿主传给已启用的本地工作进程。适配器通过 127.0.0.1 的 HTTPS 连接校验证书并携带临时令牌。

- `health` 检查就绪状态。`windows` 返回应用窗口、可用观察模式和显示器。
- `observe` 指定根窗口和 `semantic` 或 `visual`，过滤受保护控件，或校验图片摘要与尺寸。
- `act` 绑定新观察的状态编号和单次请求编号，一次只派发一个动作。结果不明时禁止自动重试。动作派发后还需新观察验证效果。

协议对照 [NVIDIA NOCA v0.0.1](https://github.com/NVIDIA/NOCA/blob/v0.0.1/controllers/docs/computer.md)。仓库不含 NVIDIA 二进制包。自动测试使用本地替身。

## 更新目录

1. 修改适配器，补充模拟事件和错误路径测试。调整 `scripts/index.mjs` 中的版本号。更新公共 worker 时对受影响的适配器一起递增版本。
2. 运行 `node scripts/index.mjs` 和 `node --test`。设置环境变量 TEST_CHROMIUM=1 可执行额外的本地浏览器测试，不需要第三方账号。
3. 同时提交代码和生成的 registry.json。更新仅限宿主审核过的 ID、协议和权限。改变权限或增加新 ID 时需要宿主同步审核。索引和文件信任同一个官方仓库，校验值不能独立证明发布者身份。
4. 在相邻的 opencot-agent 工作副本生成内置快照时使用 `node scripts/index.mjs --bundle`。命令同时重写本仓的 registry.json 和相邻仓库的 src/plugin-index.mjs。Agent 安装包包含该快照，可在离线环境安装对应版本。

## 平台参考

- [飞书 Node SDK](https://github.com/larksuite/oapi-sdk-nodejs) 和 [飞书长连接协议](https://github.com/larksuite/oapi-sdk-go/tree/v3_main/ws)
- [钉钉 Stream](https://github.com/open-dingtalk/dingtalk-stream-sdk-nodejs)
- [企业微信智能机器人](https://github.com/WecomTeam/wecom-aibot-python-sdk)
- [微信 iLink 协议](https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol_zh_CN.md)
