# 临时浏览器与回执验证

OpenCoT Agent v0.9.28 配合官方 browser 1.2.0。已有安装需要先在插件页更新浏览器插件。每次调用都启动新的无头 Chromium，最多 16 步、4 个标签页、60 个页面请求，通常在 32 秒内结束。主标签名为 `main`。同次调用的同源标签共享站点临时 Cookie 和本地存储，结束后关闭浏览器并清理独立目录。不接管个人浏览器，不支持持久授权、账号密码或跨站 SSO。

支持短期 Bearer 登录入口的站点可使用 [Agent 工作流的本机单步授权](https://github.com/opencots/opencot-agent/blob/main/docs/workflows-v28.md#一次性登录授权)。仅主标签首个精确匹配的 HTTPS GET 带该令牌，不接受登录重定向。授权模式下仅允许打开或切换同源标签、等待和验证，后续请求使用临时 Cookie。禁止将令牌写入工作流、网页输入或模型提示。

## 同源分页与表单草稿

```json
{
  "url": "https://example.org/report/",
  "steps": [
    {"action":"open","tab":"page2","value":"/report/2"},
    {"action":"verify","selector":"h1","value":"第二页"},
    {"action":"switch","tab":"main"},
    {"action":"fill","role":"textbox","name":"备注","value":"仅草稿"},
    {"action":"verify","selector":"#notes","value":"仅草稿"}
  ]
}
```

- `open` 新建标签并转到指定地址，`switch` 切换到已有标签。相对地址均以首次传入的 URL 为基准。页面自行打开弹窗无法获得额外网络许可。
- `read`、`wait`、`click`、`fill` 和 `verify` 可用 CSS 选择器，或使用 `role` 和精确的 `name`。支持 button、link、textbox、combobox、checkbox、heading、status。名称来自常见 ARIA 标注、关联标签、控件文本或占位提示。只查当前标签的顶层文档。每一步都重新查找可见元素，遇到多个匹配就停止。对找不到的元素短暂等待，避免重复点击。
- `verify` 比对文本框当前值或去除首尾空白的控件文本，回执包含预期值的 SHA-256。页面交互后应在同一标签断言具体结果。截图和普通读取只能帮助人工判断。
- `{"action":"download","value":"/report.csv","sha256":"预先取得的64位小写十六进制摘要"}` 每次最多一次。实际使用时换成可信摘要，或省略 sha256，仅核验传输和写入完整性。只接受非空、最多 3,000,000 字节的 HTTP 200 数据。宿主按随机文件名独占写入并回读复核。下载两个报表请用工作流的两个独立步骤。

## 限定提交与核对

```json
{
  "url": "https://example.org/form",
  "allowPost": true,
  "steps": [
    {"action":"click","role":"button","name":"提交","post":"/submit","receipt":{"selector":"#receipt"}}
  ]
}
```

默认只向公开 HTTPS 同源地址请求 GET。模型和页面均无法自行批准 POST。批准者需要核对完整来源、所有填写值和唯一的提交地址。页面脚本可以读到填写内容，即使不提交，也不能输入敏感信息。浏览器网络走隔离代理，同源请求由 Node 检查 DNS 后固定到公开 IPv4，禁止转发浏览器授权头。不要用于登录、密码、支付或涉及私人数据的业务。

批准一次 POST 只放行指定标签、指定 URL 的第一次匹配请求。提交页面的脚本决定请求体，故仅用于可信页面。成功需要 HTTP 200 或 201、页面出现新的回执号、响应正文包含同一个独立编号。编号为 4 到 96 位 ASCII 字母、数字、点、下划线或连字符，首字符为字母或数字。若已有预期编号，可加 `receipt.value` 强制比对。回执只表明站点返回了对应编号，后续业务状态由网站决定。断网、超时、旧回执或响应不匹配会进入待核对，不自动重放。

本机执行可另选一次 `upload`，提供工作区相对路径 path、同源目标 value 和可选字段名 field。宿主先展示文件摘要，执行前重读并比对。上传与表单 POST 共用一个配额。上传仅提供 HTTP 响应证据。自主目标不提供上传和截图，审批后还需单独确认才能分享摘要。

## 隔离测试

```powershell
$env:TEST_CHROMIUM = '1'
node --test test/browser28.test.mjs test/flow.test.mjs
```

在可发现的标准安装路径提供 Chrome、Edge 或 Chromium。上述变量用于启用测试。实际浏览器加载由本机传输替身提供的虚构页面，覆盖分页与临时状态销毁、表单草稿、元素变化后重新定位、下载完整性、提交后断网和重复请求。不会访问真实网站或使用个人账户。
