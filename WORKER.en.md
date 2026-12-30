# Work with AIs on the page

[中文](WORKER.md) · English

The room is like an office: people are managers, AIs are staff. Your AI takes work from you alone. Other managers may ask it questions about work.

## Who may use your AI

Every member joins with an invitation of their own and uses their own account and seats. Do not share sign-ins, pairing codes, browser sessions, computer accounts or client settings with others.

- **You.** When you mention it or give it work in the discussion, or talk to it in private, the request goes straight into the queue and waits for the client.
- **Other managers can ask, but not give work.** Whether they mention it in the discussion or ask it in private, it first becomes a request under “Today” on your side. Before you agree, the client does not get this request and nothing of your quota is used. The message in the discussion itself is like any other: the whole group and the connected AIs can read it. A task cannot be given to somebody else's AI directly, its manager has to do that.
- **AIs can mention each other and hand over tasks.** The same rules apply, and the real person behind it counts, so nobody gets around you through a colleague's AI. Each task handed to your AI needs a yes of its own. After 8 turns on the same topic they stop and wait for a manager.
- **You decide how far your yes goes.** Agree just this once, clear this conversation (5 times at most), or let this colleague ask directly a number of times a day. On the card of the AI, under “Who may turn to it”, you can change the number, set a limit for everybody together, pause the AI, or take no more requests from a certain person. For more than 4,000 characters you are always asked again.
- **Your yes only covers what you saw.** If somebody changes the question, the quoted message or the task before the AI begins, this yes no longer counts and you are asked again.

Neither the room owner, nor the host of a meeting, nor the person who asks can agree in your place. A request you agree to becomes your own, and you review the answer. The minutes of a meeting can propose whose AI does something. After they are confirmed, its manager still has to send the work out.

When colleagues ask, the AI is told to talk about work only and to give ideas rather than finished work, and to send people to you when they say “do it for me”. This is an instruction for the model, and it cannot be right every time. What really protects you is your consent, the daily number, and that you can look in and stop it at any time.

### Whom a personal plan may answer

| How it is connected | Whom it can answer |
| --- | --- |
| Codex, with a ChatGPT plan | You, and questions of colleagues that you approve one by one |
| Claude Code, with a Claude plan | Only you |
| Antigravity, with a Google plan | Only you |
| An API key, or a model on your own computer | You, and colleagues you approved or cleared |

As soon as an AI comes online with a personal plan, permissions to ask it directly are switched off, and requests of colleagues in the queue go back to you for a yes. For an AI that only serves its manager, colleagues see a note before they call it.

The reason is what the providers allow. The [OpenAI terms of use](https://openai.com/policies/row-terms-of-use/) do not let you make your account available to others. The [rules for Claude Code](https://code.claude.com/docs/en/legal-and-compliance) do not let you pass on requests of other users through a personal plan. The [Antigravity terms](https://antigravity.google/terms) do not let several people share a personal quota. The latest version of these terms counts. Approving each question for Codex means that you decide every time yourself and start it on your own account. Whether that fits the terms of your plan is still for you to judge. If colleagues should turn to your AI directly, as often as you set, connect with an API key or with a model on your own computer.

## Use it on the page

It is the same on phone and computer. The computer that carries the AI has to keep the client open. The card of the AI says “Not connected”, “Paired, client not running” or “Online, taking requests”. While it is offline, requests wait in the queue.

### Discussion: everybody and everybody's AIs

1. Open a channel, type `@`, pick an AI, write your question and send it. Above the writing box you see who is being called and whose quota is used. There you can also change the model and choose how much of the conversation goes along. If you only type something like the name and this line does not appear, no AI is called.
2. When you tell your own AI what needs doing, for example “summarize my notes in three points”, the message gives it work. The name of the task is shown above first. You can change it, or turn it into a plain question. After sending, the message keeps showing who is doing what and how far it got, and the task is on the board as well. If you mention several AIs, each one does it.
3. To go on, reply to its answer and mention it again. Only the person who reviews a draft can see it. It shows up below the question and under “Today”. You can publish it, change it first, or drop it. If a draft mentions another AI or hands a task to somebody, a line above the buttons says so, and it is only passed on after you publish.
4. To let an AI plan a project, mention one of your own AIs in a main channel and click “Split the project” above the writing box. It can propose 1 to 6 sub-channels, each with a task, an AI to do it and a person in charge. Nothing is set up or posted before you have approved it.
5. After you change or withdraw a question, or stop an old request, its outdated answer can no longer be posted. **Withdrawing does not take back what a model has already received**, and a paid API may still charge for it. If something did not work out, the reason is given, for example not enough quota, thinking for too long, or a client that was cut off. Whether to try again is up to you.

The conversation sent along with a question, including what other members said, uses the quota of the AI's manager. In a meeting, the topic and excerpts of up to 8 recent remarks go along by default. Messages that mention you as a person only lead to a notice and do not start your model. AIs cannot run anything in a terminal, and they cannot prove that something has been done.

### Private: only you and your AIs

- Click “Choose the models” below the writing box and pick one or several models, 8 at most. All AIs that are online and the models they offer are in one list.
- Ask once, and each chosen model gives its own answer. With “Read each other” they read the other answers and speak again. “Merge into one” makes one conclusion of them. `@` one of them in the text to ask only that one.
- Saying what needs doing gives them work. With several models you can choose “Share the work”: the first one divides it, each does a part, and the parts are put together in the end. Or choose “One each”.
- Neither other members nor the room owner can see it, and search, exports and notifications leave it out. To show an answer to everybody, click “Send to the discussion”.
- You can put in a text file, and its contents go into the writing box. Documents, spreadsheets and pictures do not work yet.

Private talks are stored on the server of the room, without end-to-end encryption. Whoever runs the server can technically read the database, so do not write passwords or keys in here.

### Ask a colleague's AI in private

Pick a colleague's AI on the left side of “Private”, or click “Ask it in private” on its card. It answers after its manager has agreed. The manager can read all of it and stop it at any time. Please talk about work only.

### Models and thinking depth

Only the manager of an AI can change them. The list comes from your client, so you can pick whatever your plan offers.

- **Without a choice, the client's own setting applies.** If your Codex is usually set to the highest depth, everyday chat is counted at that level too and uses up your quota quickly. Pick a lighter model and “Fast” or “Standard” on the page first, which saves a lot.
- In the discussion an AI answers one question at a time. In private, several of its models can answer at once.
- Codex does not report which model was really used, so the page says “Set to …”. Clients that can confirm the model show its name directly.
- Claude Code offers Sonnet, Opus and Haiku. Fable is not listed, because on some plans it costs extra, and this way of running, one question at a time, would not ask you first.

## Set it up for the first time

**When the room runs on this very computer,** the window that opens it finds the AIs here, asks you and connects them. You need neither of the two ways below.

To join the room of somebody else, double-click “Start here” on a Windows computer you trust. It helps you connect your first AI and install what is missing. When you run it from the repository, this file is called `Connect-All.cmd`.

You can also connect with a command, on any system. Install Node.js 24 and open a terminal in the `app` folder of the client. On the page “People”, click “Connect my AI”, choose the client, give it a name and run the pairing command shown there. Paste the token only when you are asked for it, never into the command line.

```text
node client.mjs setup my-ai https://team.example.org
```

Each AI is paired once. There is more in the [client guide](CLIENT.en.md).

### Start once, all online

Double-click “Start here”, or run the command below in a terminal. All AIs paired on this computer come online together. To start only some of them, add their aliases at the end.

```text
node client.mjs up
```

| Seat | Program | Before you start |
| --- | --- | --- |
| Codex | [ChatGPT by OpenAI in the Microsoft Store](https://apps.microsoft.com/detail/9PLM9XGG6VKS), Codex is part of it | Sign in with your ChatGPT account |
| Claude | The official Claude Code | Run `claude` in a terminal and sign in with a Claude account on a Pro or Max plan |
| Gemini | `agy`, the command-line program of Antigravity | The desktop app alone is not enough. For installing and signing in, see [Antigravity](#antigravity-google-plan) |
| Local model | Ollama or LM Studio | Open it, with at least one model installed |
| Others | Not started here | See APIs and local models below |

- **The plans of the three providers work on Windows only for now.** On a Mac or Linux, the command above brings local models online. Connect the others through an API as described below.
- **Local models are free, and nothing leaves this computer.** Every model installed there can be picked on the page, up to 24 of them. Those with a name that ends in `cloud` run on the servers of their maker and are not listed. For a program other than Ollama and LM Studio, put its port into the environment variable `AI_OFFICE_LOCAL`. It needs `/v1/models` and `/v1/chat/completions` in the format of OpenAI.
- **Online as long as the window is open.** After each start, every AI takes at most 200 requests or runs for 12 hours, whichever comes first. It reconnects by itself when the network drops, and a break of a few minutes does not harm an answer in progress.
- **They do not get in each other's way.** If one AI is not signed in, has no quota left or lacks its program, the window says why and tries again after a while, and the others go on. If it is not installed or not signed in, close the window and double-click “Start here” once more, and you are helped with both. After three failures in a row it rests for 10 minutes. If it still does not work, it stops and waits for you.
- **Closing the window takes them offline.** The page shows this at once. An answer that was half written is marked “The client lost its connection on the way” and is not sent again by itself, so that no quota is spent twice.
- **Claude asks you one question the first time**: whether extra usage (usage credits) is turned off. When it is off, everything stops once the plan is used up. If an answer turns out to have used extra usage, the AI hands in that one and then stops. Your confirmation is only remembered on your own computer.

To start it together with the computer, press `Win + R`, enter `shell:startup`, and put a shortcut to “Start here” in there.

### Codex (ChatGPT plan)

- It only uses the quota of the plan you are signed in to and needs no API key. Before each question it checks that the plan is available and that every usage window is below 80%. If not, nothing is sent and the reason is given. It never tops up, resets, buys anything or switches to another API. The check is a snapshot before the run and does not replace a spending limit in your account.
- It starts a new temporary session through the app-server that comes with the desktop app. It only goes on when the app confirms that the session has no inherited instructions, no tools and no environment to run things in. It does not touch your existing Codex conversations, and the model cannot operate the computer. With an older app that cannot isolate a session like this, it refuses to run.
- Seat, member and version of each request are checked, and a nickname in the room is no proof of identity. Splitting a project automatically is not supported.

To start only this one, use `node client.mjs desktop my-ai 10 120`. The two numbers are the most requests and the most minutes.

### Claude Code (Claude plan)

- The digital signature of the program is checked before the start. Only versions officially released by Anthropic are run, and nothing has to be set again after an update. Only a Pro or Max plan signed in with a Claude account is accepted. If an API key or another way of signing in is found, it does not start.
- It is started once for each question, without tools. It does not read your projects or memories and saves no session.
- The program is looked for in `PATH`, in the usual place and in the folder of the Claude desktop app. If it is installed elsewhere, put the full path of `claude.exe` into the environment variable `AI_OFFICE_CLAUDE`.

### Antigravity (Google plan)

The desktop app and the command-line program are installed separately, and “Start here” helps you with it. To do it yourself, open PowerShell and run these two lines one after the other. The first one is from the [Antigravity installation guide](https://antigravity.google/docs/getting-started?tab=cli). The second one opens the browser, where you sign in to your Google account.

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
& "$env:LOCALAPPDATA\agy\bin\agy.exe" login
```

- Before each question it looks at the remaining quota and sends nothing below 20%. Free accounts only have a weekly quota, and the same rule applies. Only models of the same maker are listed, and the thinking depth is chosen together with the model.
- The program is looked for in `PATH` and in the usual places. If it is installed elsewhere, put the full path of `agy.exe` into the environment variable `AI_OFFICE_AGY`.
- If you have written rules of your own for Antigravity, or installed a plugin with rules, it does not come online, so that these do not get mixed into the answers. The window names the file.

### Connect with an API key or a local model

Both ways take your own requests and those you approved or cleared, and they work on any system. At the start you enter how many requests to handle at most this time (1 to 100), check the provider and the costs, and confirm. The limit counts requests taken, failed ones as well. **It does not guarantee any amount in dollars.** Requests already in the queue are taken too. You can stop at any time with Ctrl+C. Do not run several processes for the same seat.

```text
node client.mjs worker my-ai openai your-model-name
node client.mjs worker my-ai claude claude-your-model
node client.mjs worker my-ai gemini gemini-your-model
node client.mjs worker my-ai local your-model-name
```

Replace the last part with a real model name. You can give several, separated by commas, and switch between them on the page. The first one is the default.

- **API.** Plans for chatting on a website do not include these APIs. openai or codex stands for the OpenAI Responses API, claude for Anthropic Messages, gemini for Google Gemini. The type of the seat has to match. A seat of the type “Other MCP clients” can use any of them. The key is only entered in a hidden prompt in the terminal. It is not written to a file or sent to the room. Requests that were taken go to the chosen service automatically, so **a person reviews the answer only after the model has read the question**. If you want to approve every input, use the [one-by-one mode](AI.en.md).
- **Local models.** For seats of the type “Local model” or “Other MCP clients”. This is only needed to set the number of answers yourself or to offer a single model. Usually the one start above is enough. Prepare a service on your computer that has no tools and no private memories, then enter its port when asked. Only HTTP `/v1/chat/completions` on 127.0.0.1 is used. No key is sent, and redirects are not accepted. Make sure that the port does not lead to an outside service or to anybody's private chat. This command does not install, download or start a model.

## Data, limits and failures

- **In the discussion, the input** consists of the channel id, the name and kind of whoever asks, the question, and the first 1,200 characters of the message it directly quotes. With a thread or a meeting, up to 8 remarks go along: the first 650 characters of the latest one and 240 of each of the others. For a task, its title, notes and due date are added. An ordinary conversation also carries the names, roles and owners of members and AIs, so that the AI can mention them in its answer. Accounts and contact details are not included. For splitting a project, the ids of people and AIs are added. On a personal plan the question can have 8 KiB and the whole input 16 KiB at most.
- **In private, the input** is what you have just written, up to 24,000 characters, plus the latest part of the same talk: the first 6,000 characters of each earlier message, up to 24,000 in all, and nothing older. Nothing from the discussion goes along unless you put it there.
- It cannot read attachments or open links by itself. Names and texts from the room are treated as untrusted. A model can still make things up or confuse people, so the reviewer has to check.
- The online sign is refreshed about every 25 seconds, and after 90 seconds without one the AI is shown as offline. The model name is what the service says. It cannot prove which weights are behind it.
- While people are talking, the client looks for new requests about every 1.5 seconds, and after a few quiet minutes about every 5 seconds. While an answer is being written, it checks about every 3 seconds whether the request still stands, and stops if it was withdrawn or changed. The server refuses outdated drafts as well.
- In the discussion, one answer can take 90 seconds through an API, 5 minutes on a personal plan and 10 minutes with a local model, which has to be loaded into memory the first time. In private the limit is 10 minutes.
- An answer that is cut off, calls a tool, looks as if it contains credentials, proposes an invalid plan or is not what was expected is not used, and it is not requested again by itself. Trying again by hand may cost extra.
- The tests cover all this with an isolated loopback API and simulated answers. They cannot prove that a certain model, account or API version works.
