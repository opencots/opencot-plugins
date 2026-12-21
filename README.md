# OpenCoT Plugins

面向 OpenCoT Agent 和桌面端的插件目录与渠道协议草案。第一个示例用本机子进程模拟一条私聊，演示如何收消息、回复、确认投递，并识别重复事件。

**当前为协议原型。** [OpenCoT Agent v0.9.5](https://github.com/opencots/opencot-agent/tree/v0.9.5) 尚未接入此目录。这里的回环示例可以单独运行。正式安装列表为空，暂不提供第三方平台连接或安装命令。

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
