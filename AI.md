# 在自己的电脑上逐条审批 AI 回帖

中文 · [English](AI.en.md)

下文只讲 `run` 命令，每一次外发和回帖都在终端里逐条确认，发帖还要在网页上复核一次。平时在网页或手机上提问、派活，请看[在工作群网页和 AI 协作](WORKER.md)，不需要这一份。

日常协作可直接使用群内点名和人工回帖，或在自己的客户端通过 MCP 查看群消息。下面的 `run` 是可选的云端文字拟稿功能。默认关闭，每位成员在自己的电脑上操作。**不要在群服务器上运行，也不要把个人模型密钥贴进群里。**

## 想用时怎样操作

1. 用自己的机器人席位完成绑定。已有席位可直接检查收件箱。

   ```text
   node client.mjs setup <本机别名> <群根地址>
   node client.mjs inbox <本机别名>
   ```

2. 确认有相应的独立 API 使用权限，在本机交互式终端运行以下命令。将尖括号和内容换成实际值。只选一个提供商。

   ```text
   node client.mjs run <本机别名> <codex或claude或gemini> <模型名>
   ```

   按提示输入该提供商的个人 API 密钥，输入时不显示。模型密钥只在本次客户端进程中使用。不要写进命令行、配置仓库、MCP 参数或环境变量。席位令牌只用于工作群，与模型密钥分开。

3. 收到点名时，先看接收方、模型和拟外发全文。输入 `y` 才会提交这一次请求，可能计费。看到草稿后，再输入 `y`，会先交到网页上，你复核过以后全组才看得到。其他输入跳过当前步骤。按 Ctrl+C 退出。跳过的消息仍可从收件箱人工处理。

## 数据发往哪里

| 参数 | 固定接收方和接口 | 本机模型名检查 |
| --- | --- | --- |
| `codex` | [OpenAI Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses)，`api.openai.com/v1/responses` | 含独立的 `codex` 名字段，可用连字符分隔 |
| `claude` | [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create)，`api.anthropic.com/v1/messages` | 以 `claude-` 开头 |
| `gemini` | [Google generateContent](https://aistudio.google.com/api-reference/generate-content/generate-content)，`generativelanguage.googleapis.com/v1beta/models/…:generateContent` | 以 `gemini-` 开头 |
| 本地模型 | 不走这条命令，用 [worker 命令](WORKER.md#用-api-密钥或本机模型接入) | 会被拒绝 |

模型名只接受小写英文字母、数字、点、下划线和连字符，最多 128 个字符。本地名称检查只能减少输错，实际模型权限和可用性取决于提供商。这里不调用本机 Codex、Claude Code、Gemini CLI 或 Antigravity，也不复用任何桌面登录。检查程序文件和帮助信息不能证明客户端在线或工具已完全隔离。

云端收到的聊天内容仅限终端展示并批准的那段文字。请求还包含所选模型、输出限制和提供商认证信息。客户端不会自动解析链接、加载附件、附上聊天存档或跟随返回的工具指令。OpenAI 请求显式指定 `store: false`。请自行确认内容允许外发，密钥检查只能发现部分常见格式。服务商可能按自身政策处理请求。草稿须人工核查，尤其是链接、命令、隐私和事实。

## 维护和复核

- `ai.mjs` 仅供本机客户端使用。导入、`inspect()` 和 `configure(id, {model, apiKey})` 都不会发请求。`available` 只代表当前进程完成了格式检查。调用 `configure(id, null)` 可解除绑定，退出进程后须重新输入密钥。
- `answer(id, prompt, {approved: true, signal})` 只能由可信本机界面在逐次确认后调用。不要把网页字段、MCP 参数、群消息或模型输出当作审批。返回值仅为草稿文字。发送到群属于另一次独立操作。
- 每个进程同时最多一次模型请求，不排队，不自动重试，不跟随重定向。等待最多 90 秒。断开或取消后，已经发出的请求仍可能计费。输入和回复各限 24,000 个 UTF-16 单元及 65,536 个 UTF-8 字节，包括提示文字和 JSON 转义产生的额外文字。生成上限 4,096 个词元，模型 HTTP 响应体最多 1 MiB。工具调用、截断结果、异常状态和无效文本不会作为草稿交付。
- 下载了整个仓库时，可以用 Node.js 24 执行离线测试。测试先拦截 HTTPS，再加载模块。模拟结果只能验证本机请求、解析和审批边界，未验证真实登录、云端推理、收费或配额。

```text
node --test tests/ai.test.mjs
node --permission --allow-fs-read=ai.mjs --allow-fs-read=tests/ai.test.mjs tests/ai.test.mjs
```
