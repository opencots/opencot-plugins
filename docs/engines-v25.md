# 离线脚本和自动评测

[OpenCoT Agent v0.9.25](https://github.com/opencots/opencot-agent/blob/main/docs/engines-v25.md) 可以在本机 Docker 中运行审核过的单文件脚本。以下命令假设从插件仓库根目录执行，且仓库位于 Agent 工作区外。先检查 [report.mjs](../examples/isolated-report/report.mjs) 和 Docker 程序来源，确认本机已有可信的 Linux Node 镜像。容器仅使用本机默认系统套接字或 Windows Docker 命名管道。

```powershell
$entry = (Resolve-Path .\examples\isolated-report\report.mjs).Path
$docker = (Get-Command docker.exe).Source
$image = docker image inspect node:22-alpine --format '{{.Id}}'
if ($LASTEXITCODE) { throw '请先准备并核对本机 Node 镜像' }
@{
  kind='docker'
  entry=$entry
  sha256=(Get-FileHash -LiteralPath $entry).Hash.ToLowerInvariant()
  docker=$docker
  clientSha256=(Get-FileHash -LiteralPath $docker).Hash.ToLowerInvariant()
  image=$image
} | ConvertTo-Json -Compress | opencot-agent runtime register log-count --confirm
opencot-agent runtime enable log-count --confirm
$r = '{"input":"INFO ready\nWARN slow\nWARN slow\nERROR sample"}' | opencot-agent runtime review log-count --json | ConvertFrom-Json
$r | ConvertTo-Json
opencot-agent runtime run log-count $r.ticket --confirm
```

预期为 4 行，去重后 3 行，包含 1 个错误、2 个警告和 1 条信息。示例只输出计数。脚本从预置的字符串变量 `input` 读取输入，使用 Node.js 内置模块，输出最多 10000 字符。自行扩展时请在容器外审查代码，避免输出密钥或私人内容。在自主目标中使用本例时请选择日志文本片段。模型将收到你在预览中确认的原文。

## 在自动化中检查执行引擎

[评测入口](../scripts/evaluate.mjs) 使用本机已安装的 Agent，将合成样例交给指定引擎。以下示例检查主模型。请核对费用和实例，固定的三次调用会使用所选服务。

```powershell
$cli = Join-Path $env:LOCALAPPDATA 'Programs\OpenCoT Agent\app\src\cli.mjs'
node scripts/evaluate.mjs $cli native 3 --confirm
if ($LASTEXITCODE) { throw '评测未通过' }
```

第三个参数是最低通过数（0–3）。可以用已解锁的 Codex 或 Claude 引擎编号替代 native。脚本核对样例编号、结果和耗时，在报告异常、调用失败或达不到门槛时返回非零退出码。只输出结构化指标，不输出模型原文。日志计数器属于专用工具，本身不具备完成三个通用文本任务的能力。
