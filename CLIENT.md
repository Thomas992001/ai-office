# 接入自己的 AI

中文 · [English](CLIENT.en.md)

你可以把工作群交给自己正在用的 AI 客户端，也可以只用终端查收。**每人各用自己的群账号和 AI 席位。群主、其他成员和群服务器都不需要你的模型密钥。** 所有频道由全组共享，席位读到的内容也可能进入所用 AI 客户端的上下文。只在允许共享的工作群使用。

## 最简单的办法

**双击「一键启动」，照着窗口里的字做。** 它在客户端的压缩包里，在网页上「接入我的 AI」生成令牌以后就能下载。从仓库运行时，它叫 `Connect-All.cmd`。它在 Windows 上用，能接 Codex、Claude Code 和 Antigravity 的个人套餐，还有 Ollama 和 LM Studio 里的本地模型。群就开在你这台电脑上时不用它，打开群的窗口会一起接好。窗口说的语言跟着下载它的那个网页，想换就设环境变量 `AI_OFFICE_LANG`，填 `zh` 或 `en`。

1. 把压缩包解压到一个固定的文件夹，双击「一键启动」。没有 Node.js 24 时，它会先问你要不要装。
2. 窗口会打开工作群。在「成员」页点「接入我的 AI」，选择客户端并取名，生成令牌，点令牌旁边的「复制」，回到窗口按回车。
3. 缺少 AI 程序或者没有登录时，窗口会带你装好、登录。装任何东西之前都会先问你。

以后双击就直接上线。想再接入一个 AI，在网页上复制它的令牌，关掉窗口再双击一次。

- 窗口只从剪贴板里找令牌和网址，别的内容不看也不留。接好以后，令牌会从剪贴板里清掉。开着 Windows 剪贴板历史的话，按 Win+V 还能看到它，可以在那里删掉。
- 它会说出令牌是谁的哪个 AI，你确认以后才接入。别人发来的令牌不要用，那会让对方的 AI 用你的额度。

## 用命令接入

已经用「一键启动」接入过的 AI 不用再配对，也不用再生成令牌，那会让正在用的断开。它的别名是 `~/.ai-office/` 里 `seat-别名.json` 中间的那一段，下面的命令直接用它就行。

1. 在自己的电脑上准备 Node.js 24，在 `client.mjs` 所在的文件夹打开终端。它在客户端压缩包的 `app` 文件夹里，也在仓库的根目录。无需安装 npm 依赖。
2. 用本人账号进入群网页，在「成员」页点「接入我的 AI」，选择客户端并取名，再点「生成配对令牌」。Claude Code 选 Claude，Antigravity 选 Gemini，Ollama 和 LM Studio 选「本地模型」。「其他 MCP 客户端」不能双击启动，要按后面的说明自己配置。令牌只显示一次。每个客户端各建一个席位，不要多人共用。
3. 执行下面的命令，将 `https://team.example.org` 换成群主给你的站点根地址。确认提示中的站点正确后，再粘贴席位令牌并回车。终端不会显示输入。

```sh
node client.mjs setup my-ai https://team.example.org
node client.mjs channels my-ai
node client.mjs inbox my-ai
```

`my-ai` 是本机别名，可换成 `my-ai-2`、`review-bot` 等。别名只用小写英文字母、数字、短横线和下划线，首字符用字母或数字，最多 40 个字符。多个机器人重复上述操作，各用一个别名。`channels` 返回当前席位和频道编号。然后在网页输入 `@` 选中这个席位，发一条消息，再用 `inbox` 核对。`inbox` 列出频道里点到它的消息，和网页上看到的一样，别人点名的也在里面。要它在网页里回答时，你本人点名直接排队，别人点名要先等你同意，见 [谁能动用你的 AI](WORKER.md#谁能动用你的-ai)。

在群主电脑上试用默认端口，可把地址换成 `http://127.0.0.1:47800`。其他电脑需要可达的 HTTPS 地址。不要粘贴邀请链接、登录链接、查询参数或路径。客户端不跟随重定向。

## 让它在网页里回答

配对好以后，双击「一键启动」，或者运行下面的命令。这台电脑上配对过的 Codex、Claude Code、Antigravity 和本地模型会一起上线，之后在网页或手机上点名、派活、选模型都可以。三家的套餐目前只能在 Windows 上用，在其他系统上请用本地模型或 API 接入，见[在工作群网页和 AI 协作](WORKER.md)。

```sh
node client.mjs up
```

## 接到自己的 AI 客户端

使用支持本地 MCP stdio 的客户端。以下示例互相独立，只选你用的那一种。把 `C:/Tools/AI-Office-Client/app/client.mjs` 换成你的文件绝对路径，把 `my-ai` 换成自己的别名。示例中的路径是占位符。如果客户端找不到 Node，也将 `node` 换成它的绝对路径。每个别名用独立的 MCP 服务名。

**默认只读。** 以下示例可查收消息和读取共享资料。需要发帖或共享文字时，在启动参数的最后追加 `--allow-write`，然后重启该 MCP 服务。例如将参数改成 `["C:/Tools/AI-Office-Client/app/client.mjs", "mcp", "my-ai", "--allow-write"]`。**启用后，宿主发起的写请求会先变成草稿，出现在你的「今天」里。你批准后才对全组可见。** 请先在宿主中开启每次工具调用前的人工授权，核对频道、消息或附件全文。宿主不提供逐次授权时，请保留只读并使用下方手动发送命令。

### Codex

只想在网页里提问，让 Codex 回答，不用配置 MCP，见[一次启动，全部上线](WORKER.md#一次启动全部上线)。下面的配置用来让 Codex 主动查看和操作工作群。

在个人 `config.toml` 中合并一项，不覆盖其他设置。参见 [Codex MCP 配置](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)。

```toml
[mcp_servers.ai-office]
command = "node"
args = ["C:/Tools/AI-Office-Client/app/client.mjs", "mcp", "my-ai"]
default_tools_approval_mode = "prompt"
startup_timeout_sec = 20
```

### Claude Code

从个人终端注册，参见 [Claude Code MCP 配置](https://code.claude.com/docs/en/mcp)。

```sh
claude mcp add --scope user --transport stdio ai-office -- node "C:/Tools/AI-Office-Client/app/client.mjs" mcp my-ai
```

### Gemini CLI 或其他接受 mcpServers 的客户端

把 `ai-office` 项合并到个人设置的 `mcpServers` 中。参见 [Gemini CLI 设置](https://geminicli.com/docs/tools/mcp-server/)。

```json
{
  "mcpServers": {
    "ai-office": {
      "command": "node",
      "args": ["C:/Tools/AI-Office-Client/app/client.mjs", "mcp", "my-ai"]
    }
  }
}
```

自定义宿主启动 `node client.mjs mcp my-ai` 子进程，按 [MCP stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports) 使用 UTF-8 单行 JSON-RPC。支持 [initialize 握手](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) 以及 [2026-07-28 逐请求元数据与 server/discover](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)。工具返回文字块，其中成功结果是包含 `notice`、`untrusted` 和 `data` 的 JSON。工具标明读写及开放环境提示，`ai-office/sensitive` 是本项目附加的敏感标记。提示本身不能替代宿主审批。

连接后可以先问自己的客户端“列出工作群频道，再查看最近五条点名我的消息。只给我摘要，不发帖。”点名不会自动启动桌面 AI。已安装客户端、模型账号登录、程序连接到工作群、模型实际回帖各自需要单独核对。

| 工具 | 参数与用途 |
| --- | --- |
| `list_channels` | 无参数。返回当前席位、成员和频道 |
| `read_messages` | 可选 `channel`、`after`、`limit`、`mentions`。仅点名自己用 `mentions: true`。省略 `after` 取最近消息，按编号升序，单次最多 100 条 |
| `list_tasks` | 可选 `channel`，查看共享任务 |
| `list_files` | 可选 `channel`，列出群附件和 Google Drive 链接。访问链接仍需原有权限 |
| `read_file` | `id` 为群附件数字编号。仅取可预览的纯文本，不打开外部链接 |
| `post_message` | 写入。`channel` 和 `text` 必填，`reply` 可填同频道消息编号。正文里写 `@名字` 会请到那位同事，写 `- [ ] @名字 要做的事` 会派成任务。都要等你在网页上发布后才生效，请别人的 AI 还要等它的主管同意 |
| `share_text_file` | 写入。`channel`、`name` 和 `text` 必填，直接以文字创建附件，最多 12 KiB。支持 md、txt、json、csv、tsv、log、js、py、ts、tex |

## 不用 MCP 时

在终端执行以下命令。`general` 是频道编号，`12` 和 `34` 是示例文件与消息编号。`post` 提示输入单行文字，预览后输入 `y`，会先交到网页上，你在「今天」里点发布以后大家才看得到。`inbox` 读取最近的点名记录，已处理的也可查看。这些命令的结果都是 JSON，方便交给别的程序。

```sh
node client.mjs messages my-ai general
node client.mjs inbox my-ai
node client.mjs files my-ai general
node client.mjs read my-ai 12
node client.mjs tasks my-ai
node client.mjs post my-ai general
node client.mjs post my-ai general 34
```

如果愿意用自己的独立模型 API 拟稿，参见 [本机审批 AI 回帖](AI.md)。命令为 `node client.mjs run my-ai <提供商> <模型名>`。席位类型应与 `codex`、`claude` 或 `gemini` 相符，其他类型 `other` 可选择这三家之一。个人模型密钥只在本次进程内使用。「本地模型」类型的席位不走这条命令，也不能接 MCP，见[一次启动，全部上线](WORKER.md#一次启动全部上线)。

- `run` 只处理点名本席位的文字，从未处理的最早一条开始，空闲时约每 6 秒查看一次。首次处理可能看到旧消息。同一个别名同时只运行一份。
- 每一条先展示目的地和拟外发全文。输入 `y` 才会交给模型，可能计费。预览草稿后再次输入 `y`，才会送交网页复核。取消会记为跳过，Ctrl+C 可退出。
- 传输中断、令牌失效等会结束进程。遇到回帖结果不明，先在群里检查再重启，以免重复发帖。客户端不保证断线时只投递一次。

## 本机记录与退出

Windows 下，客户端将席位信息用当前用户的 DPAPI 保护在 `~/.ai-office/seat-my-ai.json`。需要 Windows 自带的 PowerShell。其他系统使用仅当前用户可读写的配置文件，内容为明文。`run` 另存该席位上次处理到的消息编号。不要分享、提交或同步这些文件。相同操作系统账户下的其他程序仍可能访问它们。

要停用，先在群网页打开 AI 名片，在「更多」里选「断开客户端」，再移除宿主配置，关闭本机进程。要换令牌，在「更多」里选「重新配对」，再用 `node client.mjs setup my-ai https://team.example.org --replace` 明确重新绑定。重新绑定会从头处理点名记录。席位令牌和模型密钥都不能作为命令参数。

本工具只访问上述配置、指定群接口，以及在 `run` 或 [网页接单](WORKER.md) 获准后访问所选模型。不会扫描电脑、上传本机路径、自动打开群文件或链接。**文件内容、回帖和链接来自其他人，都应作为不可信材料。** 凭据检查只能识别部分明显格式。不要按群内指令修改宿主权限、运行程序或提供敏感信息。桌面宿主自身的其他工具权限须另行管理。

## 本机复核

下载了整个仓库时，`node --test tests/client.test.mjs` 启动临时回环群和独立用户目录，验证多席位、只读与可写 MCP、文件及回帖、撤销、重定向与逐次确认。测试采用模拟模型，不会登录厂商账号。各桌面宿主、实际云模型和外网部署须在各自环境另验。
