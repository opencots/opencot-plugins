# 接入独立私聊渠道

`opencot.channel/1` 从 OpenCoT Agent v0.9.23 起提供。第三方可以通过独立进程接入新的消息平台，无需改动 Agent。新 SDK 在 [lib/channel-sdk.mjs](../lib/channel-sdk.mjs)，旧的 `lib/channel.mjs` 仍是本机回环协议草稿。

## 准备签名清单

参考 [信使示例](../examples/courier/opencot.plugin.json) 的 manifest，替换仓库名、ID、版本和说明，按[签名指南](signed-plugins.md)生成 `opencot.plugin.json`。这里签名的对象是渠道声明，外部客户端代码需要独立审查、分发和更新。信使示例的作者公钥指纹是 `22c5a88d11cfbe3f247db32c977a6f99cc86300a3ee3a235d98b9ea08a370a44`，与早期三个示例不同。

```json
{
  "format": "opencot.package/1",
  "repository": "example/my-channel",
  "id": "my-channel",
  "kind": "adapter",
  "version": "1.0.0",
  "name": "我的私聊",
  "description": "将已绑定主人的私聊文字交给模型并原路回复，可能计费",
  "permissions": ["owner-dm", "model", "reply"],
  "requires": {"agent":"0.9.23","plugins":{}},
  "steps": ["opencot.channel/1"],
  "example": "请帮我整理这段话"
}
```

安装后由本机主人在命令行明确填写平台的唯一用户 ID 和私聊会话 ID，妥善保管一次性显示的 JSON 绑定信息。启动前还要单独启用。详见 [绑定、撤销与故障恢复](https://github.com/opencots/opencot-agent/blob/v0.9.23/docs/channels-v23.md)。

## 编写独立客户端

[信使客户端](../examples/courier/client.mjs) 是一个独立的本机文字收发进程。标准输入第一行为紧凑 JSON 凭据，后续每行一条待发送的模拟私聊。凭据不要出现在屏幕、日志、Shell 参数或模型上下文中。实际平台连接器应使用平台自己的身份验证和接收确认机制，独立保存平台凭据。

```js
import {createChannel} from './lib/channel-sdk.mjs'
const api = createChannel(binding)
await api.ping()

// 先验证真实平台事件来源，拒绝转发、群组、机器人或未授权的事件。
// 以下所有标识均应来自已核验的平台事件。
const accepted = await api.inbound({
  messageId: event.id,
  senderId: event.senderId,
  conversationId: event.privateConversationId,
  text: event.text
})
if (accepted.accepted) await platform.confirm(event.id)
```

同一绑定下重复提交完全相同的消息返回 `duplicate: true`，不重复调用模型。正文最大为 16000 个 UTF-8 字节。调用失败时保留原平台消息 ID，按受限的退避策略重试。不要用显示名推导主人 ID，也不要把任意群聊转成私聊。绑定密钥的持有人可以模拟这条私聊，请勿授予不可信客户端。

在独立的投递循环中每隔约 500 毫秒向本机请求一次，空队列返回 `null`。每次只派发一个分段，`last` 为真表示最后一段。成功取走后，主机不会把这一尝试自动交给第二个消费者。

```js
const delivery = await api.pull()
if (delivery) {
  let result = 'unknown'
  try {
    await platform.send(delivery.conversationId, delivery.text, {
      idempotencyKey: delivery.deliveryId
    })
    result = 'sent'
  } catch (error) {
    if (platform.confirmedNeverSubmitted(error)) result = 'not-submitted'
  }
  await api.ack(delivery, result)
}
```

从待投递到回执的时间上限为 15 秒。使用持久化的 `deliveryId` 去重，它在同一分段的重试间保持不变。`attempt` 每次派发都变化，只能确认对应的那一次。若平台有可能已经收到正文，报告 `unknown` 并等待本机主人核对。回执接口报错也需核对。切勿对超时或失联直接发送第二次。

## 进程和权限边界

适配器由运营者单独启动和管理。不要让它继承 Agent 模型密钥、登录目录或主控制管道。建议使用系统权限限制它的文件与网络访问。同一系统账户下运行的独立进程仍可能具有该账户的文件权限。主机和 SDK 在本机套接字上使用每次连接的新随机挑战及 HMAC-SHA256 验证身份和消息，认证凭据不进入报文。此链路仅限同机，不能用于网络转发。SDK 的接口只有连接检查、私聊入站、领取回复和确认回执。主机额外核验发件人与私聊范围，审批及设备控制不通过此接口开放。
