# 编写独立签名插件

OpenCoT Agent v0.9.20 支持 `opencot.package/1`。使用 Node.js 22.16 或更新版本，无需安装依赖。宿主解释 JSON 中允许的步骤，第三方包不能提交 JS、shell、安装脚本、网络地址或自行申请读取文件。

## 创建第一个工具

在你的插件仓库内创建 `manifest.json`，将 `repository` 改成实际的小写 GitHub 仓库名。仓库和目录必须能公开访问，也可以直接分发离线签名 JSON。

```json
{
  "format": "opencot.package/1",
  "repository": "example/my-tools",
  "id": "clean-list",
  "kind": "tool",
  "version": "1.0.0",
  "name": "整理列表",
  "description": "拆分逗号分隔的内容，去重后按行列出",
  "permissions": ["text"],
  "requires": {"agent": "0.9.20", "plugins": {}},
  "steps": ["split-comma", "trim-lines", "drop-blank", "unique-lines", "bullet-lines"],
  "example": "测试，交付，测试"
}
```

用本仓的 [SDK 命令](../scripts/sign-plugin.mjs) 生成作者密钥和签名包。示例中 `$sdk` 指向本仓的绝对路径，当前目录为你的插件仓库。生成的私钥必须保存在仓库外的个人安全目录。使用已有作者密钥时跳过生成步骤。

```powershell
$sdk = 'D:\AI\opencot-plugins'
$key = Join-Path $HOME '.opencot-plugin-author.pem'
node "$sdk/scripts/sign-plugin.mjs" keygen $key
node "$sdk/scripts/sign-plugin.mjs" sign manifest.json $key opencot.plugin.json
node "$sdk/scripts/sign-plugin.mjs" verify opencot.plugin.json
```

工具不会覆盖已存在的输出文件。发新版时提高 `version`，用同一个作者密钥另存新的签名文件，核对后再替换仓库中的 `opencot.plugin.json`。只发布签名包、许可和使用说明，绝对不要提交私钥。另行向用户公布 `author` 指纹。建议明确说明插件的输入去向和模型调用预算。

发布后，用户运行 `opencot-agent plugin review github:example/my-tools`。宿主会把分支或标签解析为提交号，读取该提交中的签名包。用户在本机核对步骤、指纹和权限后才可安装，安装后还须单独启用。详见[用户指南](https://github.com/opencots/opencot-agent/blob/main/docs/plugins-v20.md)。

## 步骤与依赖

| 类型 | 权限列表 | 能力 |
| --- | --- | --- |
| `tool` | `["text"]` | 在本机处理文本，1 至 16 步 |
| `skill` | `["text","model"]` | 1 至 5 条模型提示词，第一步必须含 `{{input}}`，可用 `{{previous}}` 引用上一条回复。模型调用可能计费，无原生工具 |
| `adapter` | `["owner-dm","model","reply"]` | [独立双向私聊](channel-sdk.md)，使用 `opencot.channel/1`。需要 Agent 0.9.23 以上和本机主人单独绑定，外部进程需另行审查 |
| `channel` | `["text","owner-message"]` | 先运行文本步骤，主人核对预览后方可投递。额外声明 `requires.channel`，取值为 `loopback`、`feishu`、`wechat`、`wecom` 或 `dingtalk`。宿主核验绑定，不向插件提供凭据和外部收件地址 |

文本步骤按数组顺序应用于前一步结果。支持 `trim`、`trim-lines`、`drop-blank`、`unique-lines`、`sort-lines`、`number-lines`、`bullet-lines`、`split-comma`、`join-comma`、`upper`、`lower`、`count-lines`、`json-pretty`、`json-compact` 和 `prefix-lines:固定前缀`。输入最多 8000 个字符，单步输出最多 16000 个字符。JSON 格式化按 JavaScript 数值精度处理，长编号请使用字符串。

工具和渠道可以依赖最多 4 个本机已安装的纯文本工具。用 `"plugins":{"clean-list":"1.0.0"}` 声明精确版本，在步骤中写 `"use:clean-list"`。每个依赖都要明确声明和使用。启用时会检查依赖已启用，禁止循环关系或隐式安装其他包。模型技能不能使用这些依赖。

## 格式与测试

- [共享校验器](../lib/plugin-bundle.mjs) 定义全部允许字段与步骤。签名对象为递归按键名排序、用 `JSON.stringify` 紧凑序列化的 UTF-8 manifest。签名采用 Node.js 的 Ed25519，包中 `signature` 和 SPKI 公钥 `publicKey` 使用 Base64，`author` 为公钥 DER 的 SHA-256 十六进制摘要。
- 示例包括[本地工具](../opencot.plugin.json)、[模型技能](../examples/brief/opencot.plugin.json)和[渠道模板](../examples/summary-channel/opencot.plugin.json)。三份示例共用一次性作者公钥，私钥未保存。指纹为 `7b1a8538d7c368e7f6aeb3ab0cc8342ab681b2b3d1e7f49ffdf6c6373a5d1d97`。
- 在本仓运行 `node --test test/plugin-bundle.test.mjs` 检查签名、篡改和步骤限制。维护者运行 `node scripts/index.mjs --bundle` 生成 `registry.json` 的 `packages` 目录、相邻 Agent 的校验器和离线示例。`adapters` 仍保留给官方适配器，原有 `plugins` 字段保留给桌面市场。
