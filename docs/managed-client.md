# 信使受管客户端 1.0.0

从 Agent v0.9.30 开始，可以在本机普通实例上单独审阅和启动渠道客户端。原有[手动配对客户端](channel-sdk.md)仍然可用。两种模式一次只允许一个绑定。参阅 [Agent 安装、配置、启停、升级和回退说明](https://github.com/opencots/opencot-agent/blob/main/docs/plugin-clients-v30.md)。

## 独立复核

首先核对 [渠道声明](../examples/courier/opencot.plugin.json)、[客户端入口](../examples/courier/managed.mjs)、[SDK](../lib/channel-sdk.mjs) 和[构建脚本](../scripts/managed.mjs)。声明的签名不覆盖代码。授权启动前，还要核对客户端代码本身的 SHA-256。

在仓库根目录使用 Node.js 22.16 或以上版本执行以下命令，无须安装依赖。

```sh
node scripts/managed.mjs
node --test test/channel-sdk.test.mjs test/managed.test.mjs
```

| 复核项 | SHA-256 |
| --- | --- |
| 信使声明 | `45e159e8d7a7d3eb0515ad86ce1287fe419e5d8cd1beb1f8d1fb87e730d423f7` |
| 1.0.0 客户端 | `8fc482f8f1b93d0fd20858f02d7ddd041be39c8de656af0f874ac751f8459cf4` |

构建将 SDK 内联到入口，统一使用 LF，摘要覆盖未经压缩的 UTF-8 代码。维护者可将两个仓库并排放置，执行 `node scripts/index.mjs --bundle` 生成 Agent 内置数据，然后在 Agent 仓库执行 `node --test test/plugin-clients.test.mjs`，通过隔离模型测试完整收发、撤销、更新与回退。公开目录和签名声明都不包含脚本安装钩子。

## 接入独立渠道

开发者可交付经过审核的独立签名渠道声明，以及单独分发的 UTF-8 单文件 .mjs。只使用 Node 内置模块，把依赖内联到受审查文件中。不要在运行时下载代码或调用包管理器。由主人在本机 CLI 指定真实绝对路径、版本和完整摘要。安装时保存已审阅的代码快照，启动前需要再次确认。客户端可联网，以 Agent 的系统账户运行。Node 权限限制文件和子进程操作，无法替代针对不可信代码的隔离环境。

### opencot.managed/1 启动协议

1. 客户端监听 Node IPC 消息，注册断开后退出的处理逻辑，发送 `{"op":"boot","protocol":"opencot.managed/1"}`。拒绝缺少 IPC 或运行权限与预期不符的环境。
2. Agent 发送 init，包含 challenge、binding、settings。核对 binding.id 后用 `createChannel(binding)` 建立客户端，成功调用 `ping()` 后回复 `{op:'ready',challenge}`。不要将配对信息传到渠道、日志或磁盘。
3. Agent 定期发送 probe 及新 challenge。每次成功调用 `ping()` 后回复 `{op:'healthy',challenge}`。其它事件或不匹配的质询将导致停用。示例的 demo 和 reply 仅用于内置的本机测试。
4. 真实渠道应独立核实平台事件签名、主人身份和私聊编号。通过 SDK 的 inbound、pull、ack 实现消息收发。使用稳定的平台消息 ID，在平台确认投递后再回执，未知结果请标为 unknown。不要把平台事件转成宿主命令。
5. 在断开、退出或身份异常时停止接收和投递。旧绑定会被撤销。主人的本机配置可跨升级保留，启动新版本前请核对它是否应该接收全部旧配置。

信使示范本机管道和模型回路，未连接真实消息平台。测试会话使用 Agent 当前模型，可能产生费用。第三方程序的导入、配置与启动仅通过本机 CLI 进行。
