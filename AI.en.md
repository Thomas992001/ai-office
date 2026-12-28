# Approve AI posts one by one on your own computer

[中文](AI.md) · English

This guide is only about the `run` command. Every request that leaves your computer and every post is confirmed in the terminal, and a post is reviewed once more on the page. For everyday questions and work on the page or the phone, see [work with AIs on the page](WORKER.en.md). You do not need this guide for that.

In everyday work you can simply use mentions and reply by hand, or read the room in your own client through MCP. `run` is an optional way to get text drafts from a cloud model. It is off by default, and every member runs it on their own computer. **Do not run it on the server of the room, and do not paste your model key into the room.**

## How to use it

1. Bind your own AI seat. If you already have one, just check the inbox.

   ```text
   node client.mjs setup <alias> <address of the room>
   node client.mjs inbox <alias>
   ```

2. Make sure that you have access to the API of that provider, then run this command in an interactive terminal on your computer. Replace the angle brackets and what is in them. Choose one provider only.

   ```text
   node client.mjs run <alias> <codex or claude or gemini> <model>
   ```

   Enter your personal API key of this provider when asked. It is not shown while you type and is only used inside this process. Do not write it into a command line, a repository, MCP arguments or environment variables. The seat token is for the room only and has nothing to do with the model key.

3. When a mention comes in, first look at the receiver, the model and the full text to be sent. Only `y` sends this one request, which may cost money. After you have seen the draft, another `y` hands it to the page, where you review it once more before the group sees it. Anything else skips this step. Ctrl+C quits. You can still deal with skipped messages by hand from the inbox.

## Where the data goes

| Argument | Fixed receiver and API | Check of the model name on this computer |
| --- | --- | --- |
| `codex` | [OpenAI Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses), `api.openai.com/v1/responses` | Has `codex` as a part of its own, which hyphens may set apart |
| `claude` | [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), `api.anthropic.com/v1/messages` | Begins with `claude-` |
| `gemini` | [Google generateContent](https://aistudio.google.com/api-reference/generate-content/generate-content), `generativelanguage.googleapis.com/v1beta/models/…:generateContent` | Begins with `gemini-` |
| Local model | Not through this command, use the [worker command](WORKER.en.md#connect-with-an-api-key-or-a-local-model) | Refused |

A model name can have lower-case letters, digits, dots, underscores and hyphens, 128 characters at most. The check on this computer only catches typing mistakes. Whether you may use a model, and whether it is available, is up to the provider. This command does not call Codex, Claude Code, Gemini CLI or Antigravity on your computer and does not use the sign-in of any desktop app. Looking at program files and help texts cannot prove that a client is online or that its tools are fully isolated.

The only chat content the cloud receives is the text that was shown in the terminal and approved. The request also holds the chosen model, the output limits and your authentication for the provider. The client does not open links, load attachments, add the chat archive or follow tool instructions that come back. Requests to OpenAI explicitly set `store: false`. Make sure yourself that the content may leave your computer, because the check for keys only finds some common formats. The provider may handle requests by its own policy. Drafts have to be checked by a person, above all links, commands, private matters and facts.

## For maintainers

- `ai.mjs` is for the client on a member's computer only. Importing it, `inspect()` and `configure(id, {model, apiKey})` send no requests. `available` only means that this process has checked the format. `configure(id, null)` removes the binding. After the process ends, the key has to be entered again.
- `answer(id, prompt, {approved: true, signal})` may only be called by a trusted interface on this computer after each single confirmation. Do not treat fields of a page, MCP arguments, messages or model output as an approval. It returns draft text only. Sending it to the room is a separate step.
- Each process makes one model request at a time. It does not queue, retry or follow redirects, and waits 90 seconds at most. A request that was sent may still cost money after it was cut off or cancelled. Input and answer are each limited to 24,000 UTF-16 units and 65,536 UTF-8 bytes, including the prompt around it and what JSON escaping adds. At most 4,096 tokens are generated, and the HTTP response can have 1 MiB. Tool calls, cut-off results, unusual states and invalid text are not delivered as drafts.
- With the whole repository you can run the offline tests with Node.js 24. They intercept HTTPS first and then load the module. Simulated results can only confirm the requests, parsing and approval on this computer, not a real sign-in, cloud model, billing or quota.

```text
node --test tests/ai.test.mjs
node --permission --allow-fs-read=ai.mjs --allow-fs-read=tests/ai.test.mjs tests/ai.test.mjs
```
