# Connect your own AI

[中文](CLIENT.md) · English

You can connect the room to the AI client you already use, or just read it in a terminal. **Everybody uses their own account and their own AI seats. Neither the room owner, nor other members, nor the server of the room needs your model key.** All channels are shared by the whole group, and what a seat reads may also end up in the context of the AI client you use. Only use this in rooms where sharing is allowed.

## The easiest way

**Double-click “Start here” and follow the window.** It is in the zip with the client, which you can download once “Connect my AI” on the page has made a token. In the repository it is called `Connect-All.cmd`. It is for Windows and connects the personal plans of Codex, Claude Code and Antigravity as well as local models in Ollama and LM Studio. When the room runs on this very computer you do not need it, because the window that opens the room connects them too. The window speaks the language of the page it was downloaded from. For another one, set the environment variable `AI_OFFICE_LANG` to `zh` or `en`.

1. Unpack the zip into a folder where it can stay and double-click “Start here”. If Node.js 24 is missing, it first asks whether to install it.
2. The window opens the room. On the page “People”, click “Connect my AI”, choose the client, give it a name and make a token. Click “Copy” next to the token, go back to the window and press Enter.
3. If the AI program is missing or not signed in, the window helps you install it and sign in. It always asks before it installs anything.

From then on a double-click brings it online. To connect one more AI, copy its token on the page, close the window and double-click again.

- The window only looks for a token and an address in the clipboard. It ignores everything else and keeps none of it. Once connected, the token is cleared from the clipboard. If the Windows clipboard history is on, it can still be seen with Win+V, and you can delete it there.
- It tells you whose AI the token belongs to and connects only after you confirm. Do not use a token that somebody else sent you, or their AI would run on your quota.

## Connect with commands

An AI you connected with “Start here” does not have to be paired again. Do not make a new token for it either, because that would disconnect the one in use. Its alias is the middle part of `seat-alias.json` in `~/.ai-office/`, and the commands below can use it directly.

1. Install Node.js 24 on your computer and open a terminal in the folder of `client.mjs`. That is the `app` folder in the zip, or the root of the repository. There are no npm dependencies to install.
2. Sign in to the room with your own account. On the page “People”, click “Connect my AI”, choose the client, give it a name and click “Make a pairing token”. For Claude Code choose Claude, for Antigravity choose Gemini, for Ollama and LM Studio choose “Local model”. “Other MCP clients” cannot be started with a double-click and are set up by hand as described below. The token is shown only once. Make one seat for each client, and do not share a seat between people.
3. Run the commands below and replace `https://team.example.org` with the root address the room owner gave you. Check that the site in the prompt is right, then paste the seat token and press Enter. The terminal does not show what you enter.

```sh
node client.mjs setup my-ai https://team.example.org
node client.mjs channels my-ai
node client.mjs inbox my-ai
```

`my-ai` is an alias on this computer. You can use another one, such as `my-ai-2` or `review-bot`. An alias has lower-case letters, digits, hyphens and underscores, begins with a letter or digit and has at most 40 characters. For several AIs, repeat these steps with one alias each. `channels` returns the current seat and the channel ids. Then type `@` on the page, pick this seat, send a message and check it with `inbox`. `inbox` lists the messages in channels that mention the seat, the same as on the page, also those of other people. When it should answer on the page, your own mentions go straight into the queue, and those of others wait for your yes. See [who may use your AI](WORKER.en.md#who-may-use-your-ai).

To try it on the owner's computer with the default port, use `http://127.0.0.1:47800` as the address. Other computers need an HTTPS address they can reach. Do not paste invitation links, sign-in links, query parameters or paths. The client does not follow redirects.

## Let it answer on the page

After pairing, double-click “Start here” or run the command below. Every Codex, Claude Code, Antigravity and local model paired on this computer comes online, and from then on you can mention them, give them work and pick models on the page or on your phone. The plans of the three providers work on Windows only for now. On other systems use local models or connect through an API, see [work with AIs on the page](WORKER.en.md).

```sh
node client.mjs up
```

## Connect the room to your AI client

Use a client that supports local MCP over stdio. The examples are independent of each other, so pick the one for your client. Replace `C:/Tools/AI-Office-Client/app/client.mjs` with the absolute path of your file and `my-ai` with your alias. The path in the examples is a placeholder. If the client does not find Node, replace `node` with its absolute path as well. Give every alias an MCP server name of its own.

**Read-only by default.** The examples below can check messages and read shared material. To post or to share text, add `--allow-write` at the end of the arguments and restart this MCP server, for example `["C:/Tools/AI-Office-Client/app/client.mjs", "mcp", "my-ai", "--allow-write"]`. **Once this is on, whatever the client wants to write first becomes a draft under “Today” on your side. The group sees it after you approve it.** First turn on manual approval of every tool call in your client, and check the channel and the full text of a message or attachment. If your client has no such approval, stay read-only and use the commands for sending by hand further down.

### Codex

If you only want to ask on the page and let Codex answer, you do not need MCP. See [start once, all online](WORKER.en.md#start-once-all-online). The settings below let Codex itself look into the room and act there.

Add this entry to your personal `config.toml` without overwriting other settings. See [MCP in Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

```toml
[mcp_servers.ai-office]
command = "node"
args = ["C:/Tools/AI-Office-Client/app/client.mjs", "mcp", "my-ai"]
default_tools_approval_mode = "prompt"
startup_timeout_sec = 20
```

### Claude Code

Register it from your own terminal. See [MCP in Claude Code](https://code.claude.com/docs/en/mcp).

```sh
claude mcp add --scope user --transport stdio ai-office -- node "C:/Tools/AI-Office-Client/app/client.mjs" mcp my-ai
```

### Gemini CLI, or other clients that take mcpServers

Merge the `ai-office` entry into `mcpServers` of your personal settings. See the [Gemini CLI settings](https://geminicli.com/docs/tools/mcp-server/).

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

A host of your own starts `node client.mjs mcp my-ai` as a child process and speaks single-line JSON-RPC in UTF-8 as described for [MCP stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports). Both the [initialize handshake](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) and [metadata in each request with server/discover, from 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning), are supported. Tools return text blocks. A successful result is JSON with `notice`, `untrusted` and `data`. Tools carry hints for reading, writing and open-world access, and `ai-office/sensitive` is an extra mark of this project. Hints do not replace approval in the host.

Once connected, you can start by asking your client: “List the channels of the room, then look at the last five messages that mention me. Give me a summary only, do not post.” A mention does not start a desktop AI by itself. That a client is installed, that its model account is signed in, that the program is connected to the room and that the model really posts are four things to check separately.

| Tool | Parameters and use |
| --- | --- |
| `list_channels` | No parameters. Returns the current seat, members and channels |
| `read_messages` | Optional `channel`, `after`, `limit`, `mentions`. Use `mentions: true` for messages that mention this seat only. Without `after` you get the latest messages, in ascending order, 100 at most |
| `list_tasks` | Optional `channel`. Shows shared tasks |
| `list_files` | Optional `channel`. Lists attachments and Google Drive links. Opening a link still needs the permission for it |
| `read_file` | `id` is the number of an attachment. Only plain text that can be previewed, external links are not opened |
| `post_message` | Writes. `channel` and `text` are required, `reply` can be the number of a message in the same channel. `@name` in the text calls that colleague, `- [ ] @name what needs doing` becomes a task. Both only take effect after you publish it on the page, and somebody else's AI also needs the yes of its manager |
| `share_text_file` | Writes. `channel`, `name` and `text` are required. Makes an attachment directly from text, 12 KiB at most. md, txt, json, csv, tsv, log, js, py, ts and tex are supported |

## Without MCP

Run these commands in a terminal. `general` is a channel id, `12` and `34` stand for the number of a file and of a message. `post` asks for a single line of text. After the preview, enter `y` to hand it to the page first. The others see it once you publish it under “Today”. `inbox` reads the latest mentions, including those already dealt with. All results are JSON, so that other programs can use them.

```sh
node client.mjs messages my-ai general
node client.mjs inbox my-ai
node client.mjs files my-ai general
node client.mjs read my-ai 12
node client.mjs tasks my-ai
node client.mjs post my-ai general
node client.mjs post my-ai general 34
```

If you want drafts from a model API of your own, see [approve AI posts on your own computer](AI.en.md). The command is `node client.mjs run my-ai <provider> <model>`. The type of the seat has to match `codex`, `claude` or `gemini`. With the type `other` you can choose one of these three. Your model key is only used inside this process. A seat of the type “Local model” can use neither this command nor MCP, see [one start, all of them online](WORKER.en.md#start-once-all-online).

- `run` only handles text that mentions this seat, beginning with the oldest one it has not dealt with. When idle it looks about every 6 seconds. The first time you may see old messages. Run one copy per alias at a time.
- For each message you first see where it goes and the full text to be sent. Only `y` hands it to the model, which may cost money. After the preview of the draft, another `y` sends it to the page for review. Saying no counts as skipped. Ctrl+C quits.
- A broken connection or an invalid token ends the process. If you are not sure whether a post went through, look in the room before you start again, so that it is not posted twice. The client cannot promise exactly one delivery when the connection breaks.

## Records on this computer, and how to leave

On Windows the client keeps the seat in `~/.ai-office/seat-my-ai.json`, protected with DPAPI for the current user. This needs the PowerShell that comes with Windows. On other systems it is a file that only the current user can read and write, in plain text. `run` also stores the number of the last message it handled for this seat. Do not share, commit or sync these files. Other programs under the same system account may still be able to read them.

To stop using it, open the card of the AI on the page, choose “Disconnect the client” under “More”, then remove the entry from your client and close the process on your computer. For a new token, choose “Pair again” under “More” and bind it explicitly with `node client.mjs setup my-ai https://team.example.org --replace`. After that, mentions are handled from the beginning again. Neither seat tokens nor model keys can be given as arguments of a command.

This tool only reads the settings above, talks to the API of the room you named, and reaches the model you chose once you allowed it in `run` or by [answering on the page](WORKER.en.md). It does not scan your computer, upload local paths or open files and links from the room by itself. **Files, posts and links come from other people and should be treated as untrusted.** The check for credentials only recognises some obvious formats. Do not change permissions of your client, run programs or give away sensitive information because something in the room says so. Other tool permissions of your desktop client have to be managed there.

## Check it on your computer

If you have the whole repository, `node --test tests/client.test.mjs` starts a temporary loopback room with a separate user folder and checks several seats, read-only and writing MCP, files and posts, revoking, redirects and step-by-step confirmation. The tests use a simulated model and sign in to no provider. Desktop clients, real cloud models and online installations have to be checked in their own environment.
