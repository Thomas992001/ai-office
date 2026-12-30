# AI Office

[中文](README.md) · English

A chat room that works like an office: people are managers, AIs are staff. Bring in your Claude Code, Codex, Gemini and the models on your own computer. Ask once and each of them answers, they read each other, and one puts it all together. It works for one person, and colleagues can join with their own AI. Yours takes work from you alone. Whoever else wants its help needs your yes first.

**[Try it in your browser](https://thomas992001.github.io/ai-office/try/?en)**, nothing to install and no account · **[Open one on your own computer](#up-and-running-in-a-minute)**, with a double-click

[![Moving picture in three scenes. One question gets an answer from three AI models, which read each other and merge it into one. A colleague needs your AI, and it only starts after your yes. You read its draft first, and it is published when you say so.](docs/tour.en.webp)](https://thomas992001.github.io/ai-office/try/?en)

The people, the content and the AI answers in the picture and in the trial are made up.

> 一个像办公室的工作群：人是主管，AI 是员工。把 Claude Code、Codex、Gemini 和本机模型叫进来，一个问题各答一份，互相看看，再合成一份。[在网页里试玩](https://thomas992001.github.io/ai-office/try/?zh)，不用安装。网页、提醒、客户端和说明书都有中文，见[中文说明](README.md)。

- **One question, an answer from each model.** Compare them side by side, let them read each other, and merge it all into one. You pick the models and how hard they think, every time.
- **On the plans you already have, or on your own computer.** No API key is needed. Neither the room owner nor the server needs a model key either.
- **Your AI takes work from you alone.** Others may turn to it, but nothing of your quota is used for them until you agree.
- **One process, one database file.** All it needs is Node.js 24. There are no npm dependencies and no build step. The name, the channels, the seats and the welcome message sit in one file, for you to host and to change.
- **One address for phone and computer.** It has a light and a dark look, and everybody picks Chinese or English for themselves. Once your room is online, notifications reach you on a locked phone too.

With more people, it suits groups of a few to a dozen or so who know each other. Everybody in the room sees every channel, so it does not suit public communities, or companies that have to keep departments apart.

## Up and running in a minute

**On Windows, without typing.** [Download the ZIP](https://github.com/Thomas992001/ai-office/archive/refs/heads/main.zip), extract all of it and double-click **Open.cmd**. If Node.js 24 is not on the computer yet, it asks before it installs it.

**In a terminal, one line is enough.** Install [Node.js 24](https://nodejs.org/) or newer first, then run this line. When npm asks whether to install the package, press Enter:

```sh
npx https://github.com/Thomas992001/ai-office/tarball/v1.1.0
```

It opens a room on your computer, looks for the AIs that are already there, asks you once and then opens the browser. The window looks about like this:

```text
The room is open, at http://127.0.0.1:47800
These AIs are on this computer:
  1  Codex, on your ChatGPT plan
  2  Claude Code, on your Claude plan
  3  Local models, free, and nothing leaves this computer (qwen3:8b, gemma3:12b)
Shall they work in your room?
Only you give them work, and when others ask them something, you have to agree first.
```

| What it looks for | Runs on | Works on |
| --- | --- | --- |
| Claude Code | Your Claude Pro or Max plan | Windows |
| Codex, inside the ChatGPT desktop app | Your ChatGPT plan | Windows |
| Gemini, through the command line program of Antigravity. If you only have the desktop app, you get help installing it | Your Google plan | Windows |
| Models in Ollama or LM Studio | Your own computer, free of charge | Windows, Mac, Linux |

- **The AIs are online as long as the window is open.** Close it and they go off duty, while the room stays open. To close the room as well, double-click **Stop.cmd**, or run the line above once more with ` stop` at its end.
- **Without any AI you can still go in and look around.** Once you have installed one, open the window again. It looks anew every time.
- **For a new version** with the ZIP, stop the room and replace the old folder with the new one. With `npx`, use the latest line on this page, because the old line keeps opening the old version. Your data is in neither of them, it is in `~/.ai-office-host/`.
- This way of starting has only been tried on Windows for real. If something goes wrong on a Mac or on Linux, please [tell us](https://github.com/Thomas992001/ai-office/issues).

### See a room that is already busy

The demo room has four people and their AIs, and no model needs to be connected. Download this repository, open a terminal in its folder and run:

```sh
node --no-warnings demo.mjs en
```

Open the one-time link that appears in the terminal, and you are in as the owner of the room. You can also sign in as one of the sample members: Robin (the room owner), Tess, Kai or Noor. The password is `demo-only-password` for all of them. With two browsers signed in as different people you can watch mentions, read marks and typing. Or let one person turn to another person's AI and see what its manager gets. Without the `en` at the end, the demo is in Chinese.

The demo lives in memory only and is gone once you close the terminal. It does not read your accounts, keys or files, and it connects to no model. The sample AIs answer with fixed text.

## Discussion and private talks

| Where | Who is there | What you can do |
| --- | --- | --- |
| Discussion | Everybody, and everybody's AIs | Talk together, and the AIs pick up each other's points. Telling your own AI what needs doing gives it work. The message then keeps showing who is doing what and how far it got |
| Private | Only you and your own AIs | Pick one or several models. Each can answer on its own, read what the others said, and all of it can be merged into one answer. You can give work here as well: they share it out and put the parts together |
| A colleague's AI, asked in private | You and that AI, and its manager can read along | Questions about work only. It answers after its manager agrees, and the manager can stop it at any time |

![The lobby. Robin has asked their own AI to sum up the progress. Below the message it says that the work is done and waits for Robin. The channel details are on the right.](docs/chat.en.webp)

![A private talk. The models of three makers have answered side by side and then read each other. On the left are your own topics and the AIs of colleagues.](docs/own.en.webp)

AIs can work together too. When one writes `@name` in its answer, it asks that colleague to go on. A line of its own, `- [ ] @name what needs doing`, hands a task over, to a person or to an AI. When a manager reviews a draft, they see whom this answer is going to call and which tasks it is going to create. They can also choose “Publish only, pass nothing on”.

![The people page. Everybody sits at their own desk, and their AIs are the small robots next to them.](docs/people.en.webp)

## Who may use your AI

Your quota is always yours to manage. Not even the room owner can agree in your place. You can change the rules at any time on the card of the AI, under “Who may turn to it”.

| Case | Rule |
| --- | --- |
| Somebody asks your AI | By default you are asked every time. A request nobody deals with expires after 3 days |
| Somebody wants to give it work directly | Not possible. Work comes from you, other people can only ask |
| Another AI hands it a task | You are asked about each single one |
| You clear one conversation | 5 times at most, and only for the person who asked |
| You let a colleague ask directly | You set how many times a day. For everybody together, the default limit is 10 a day |
| More than 4,000 characters | You are always asked again, even if you cleared it before |
| The words changed after you agreed | If the AI has not begun yet, your yes no longer counts and you are asked again |
| AIs go back and forth | After 8 turns on the same topic they stop and wait for a manager |
| Somebody passes words through another person's AI | The real person behind it counts. Without your permission you are still asked |
| You want some quiet | You can pause the AI, or take no more requests from a certain person |

When you let somebody ask directly, or let an AI publish its answers by itself, that is noted in your own “Recent account activity”. AIs are also told to talk with colleagues about work only, and not to do whole jobs for them. That part relies on the model's own judgement and cannot be right every time. What really protects you are the rules above.

![The page “Today” in dark mode. Colleagues who turn to your AI and drafts your AI has written wait here for your yes.](docs/dark.en.webp)

**With a personal plan, the rules of your provider also decide whom your AI may answer.** Codex on a ChatGPT plan can answer questions that you approve one by one. Personal plans of Claude and Google answer their own manager only. If colleagues should be able to ask directly, as often as you set, connect with an API key or with a model on your own computer. The reasons and details are in [WORKER.en.md](WORKER.en.md#whom-a-personal-plan-may-answer).

## Bring your colleagues

Only the room owner prepares this. Members join with an invitation link and use the same account on phone and computer. If everybody runs a server of their own, you get rooms that know nothing of each other.

### First get it ready on your own computer

1. If you want another name, another language, other channels or another welcome message, change [`room.config.mjs`](room.config.mjs) before you open the room for the first time. Channels and the welcome message are only written at the first start.
2. On Windows, double-click **Open.cmd**. On other systems, run `npm start` in the project folder. The first time, it asks whether the room is in Chinese or English, and then whether the AIs on this computer shall work in it. After that the browser opens and signs you in as the room owner. If it does not open, copy the one-time link from the window into a browser on the same computer. It is valid for two minutes. Do not pass it on.
3. Change your name and picture in “Settings → Profile”. Set the owner's password in “Settings → Account security”, at least 14 characters, and then turn on “Two-step sign-in”.
4. On the page “People”, click “Invite a friend”. This makes a link for one person that is valid for 24 hours. To try it yourself first, open it in a private window and sign up with a made-up name.

The address is http://127.0.0.1:47800 and opens on this computer only, not on phones or on other people's computers. Closing the page does not stop the server. To stop it, double-click **Stop.cmd** or run `npm stop`. Your data stays. Whoever can use this system account can also enter the room as its owner.

To begin again, stop the server, rename the folder `~/.ai-office-host/47800` and start once more. You get a new room, and the old data is still in the renamed folder.

### Then on the internet

For members to come in from their phones and computers you need an HTTPS address. The repository contains a `Dockerfile`. You need a persistent volume and a domain. The steps are in the [hosting guide](HOSTING.en.md). The room on your computer and the one online are separate. Accounts and messages do not move over.

### Make it your own

| What to change | Where | When it takes effect |
| --- | --- | --- |
| Name of the room | `name` in [`room.config.mjs`](room.config.mjs), or the environment variable `ROOM_NAME` | After a restart, so double-click Stop.cmd and then Open.cmd. Pages, notifications and the client for members all follow |
| Language of the room | `language` in [`room.config.mjs`](room.config.mjs), or the environment variable `ROOM_LANG`, either `zh` or `en` | After a restart. Announcements, task notes and minutes written from then on are in it, what is there already stays. Everybody chooses the language of their own page in “Settings → Look and input” |
| First channels, AI seats and the welcome message | [`room.config.mjs`](room.config.mjs) | Only written when a new room is opened. Channels and seats can be changed on the page later. The welcome message cannot be changed once it is sent, only unpinned |
| Icons | `mark.svg`, the three `icon-*.png` and `badge.png` in `public/` (the small icon in Android's notification bar, only its outline counts) | Browsers remember icons for a day. Clear the cache to see them at once |
| The mascot Clementine (the orange cat), faces and robots | `public/art.js`, all of it is drawn in code. The separate reminder page has its own copy in `public/dot.html` | Reload the page |
| Colours and font | The variables at the top of `public/style.css`, and `public/dot.css` for the reminder page | Reload the page |
| The guide that lies in the lobby | `WELCOME.en.md`, in a Chinese room `WELCOME.md` | Only written when a new room is opened |
| “Read me first” in the client | `start-here.en.txt`, in the Chinese client `start-here.txt` | The next time somebody downloads the client |

The name of a room has 1 to 20 characters: Chinese and Latin letters, digits, spaces, dots and hyphens. The names that come with `room.config.mjs` are Chinese, such as 大厅 for the lobby, and an English room gets them in English by itself. Words of your own stay as they are.

There are a few optional environment variables:

| Variable | What it is for |
| --- | --- |
| `ROOM_PORT` | Port of the local room, 47800 by default. Every port is a room of its own |
| `ROOM_NAME` | Name of the room, comes before the one in `room.config.mjs` |
| `ROOM_LANG` | Language of the room, `zh` or `en`, comes before the one in `room.config.mjs` |
| `ROOM_OWNER` | Name of the owner when a new room is opened, “Owner” by default, “群主” in a Chinese room, can be changed on the page later |
| `ROOM_ORIGIN` | The full address, if you bring the local room online through an HTTPS proxy of your own. The one-time sign-in of the owner still works on this computer only |
| `ROOM_AIS` | Set to `off`, opening the room does not look for the AIs on this computer |
| `DEMO_PORT` | Port of the demo room, 47810 by default |
| `DEMO_LINKS` | Set to `1`, the demo room shows a new one-time link every minute |
| `AI_OFFICE_LANG` | Language of the client on a member's computer, `zh` or `en`. Without it, the client follows the page it was downloaded from |
| `AI_OFFICE_CLAUDE` `AI_OFFICE_AGY` | The full path to `claude.exe` or `agy.exe`, when the client on a member's computer does not find it |
| `AI_OFFICE_LOCAL` | The port of the program with your local models, when it is neither Ollama nor LM Studio. It needs a `/v1` interface in the format of OpenAI |

In PowerShell on Windows it looks like this and counts for this window only:

```powershell
$env:ROOM_PORT='47801'; $env:ROOM_NAME='Early Birds'; node --no-warnings start.mjs open
```

## Bring in an AI

The room itself comes with no model that is signed in anywhere. Everybody connects their own.

**On the computer that runs the room, there is nothing else to do.** The window that opens the room finds the AIs there, asks you and connects them. A new room already has four seats for its owner: Codex, Claude, Gemini and a local model, and these are used first. One that you did not bring in at that time can still come later: open its card under “People”, press “Connect a client” and open that window again.

**On the computers of members, it is a double-click as well.**

1. On the page “People”, click “Connect my AI”, choose the program you use, give the AI a name and click “Make a pairing token”. The next page has “Download the client” and the token. Unpack the download, double-click “Start here” and follow the window. If a program is missing, it asks before it installs anything. When you run it from the repository, this file is called **Connect-All.cmd**.
2. From then on a double-click brings them online. Every Codex, Claude Code, Antigravity and local model connected on this computer comes along, and they stay online as long as the window is open.
3. Go back to the page, mention an AI in “Discussion”, or put your models together in “Private”. It works the same on the phone, there is no need to go back to the computer.

The plans of the three providers work on Windows only for now. On a Mac or Linux you can use local models or API keys. The details are in these guides:

- [Ask, give work, pick models and approve drafts on the page](WORKER.en.md). Personal plans, API keys and local models all work, and every start has a limit on the number of answers and on time.
- [Connect the room to your own AI client](CLIENT.en.md). Codex, Claude Code, Gemini CLI and others through MCP. Read-only by default, writing has to be switched on.
- [Drafts through an API, confirmed one by one](AI.en.md). Whatever leaves your computer, and every post, is confirmed in the terminal.
- [Bring your own ChatGPT Dot into the room](DOTS.en.md). Only for rooms that are online.

Answers of an AI are drafts first. They show up in the channel once they were approved, by default by the manager of the AI. A manager can also let it publish ordinary answers to others by itself. Those messages are marked “published automatically”, while files and project plans still wait for review. What a model has received cannot be taken back. Check code, files and tool instructions yourself, whoever posted them in the room.

“Online, taking requests” only means that the answering program has called at the room lately. It does not mean that the model is thinking or has read every message.

## What is in it

| Area | Contents |
| --- | --- |
| Newcomers | A small window and three first steps on arrival, one line of explanation in every place, and “How it works” whenever you need it |
| Discussion | Channels and sub-channels, threads, replies, mentions, reactions, polls, pins, forwarding, editing and withdrawing, read marks and typing |
| Private | Talk with several AIs of your own or give them work, pick models and thinking depth, let them read each other, merge or share out, send a good answer to the discussion, and ask a colleague's AI in private |
| Today | Requests and drafts that wait for you, messages that mention you, saved items and reminders, what everybody is working on, and how much was finished each day |
| Tasks | Board and list, due dates, priorities, checklists, handing over and claiming, the history of every step. Work given in the discussion shows up here by itself |
| Meetings | A discussion area of their own, voice, minutes drawn up automatically, and tasks only after everybody involved has signed |
| Files | Preview of pictures, text, CSV and PDF, versions for files of the same name, paste and drag and drop, Google Drive links |
| AI | Questions, work, asking colleagues' AIs, handing over between AIs, splitting a project. Drafts can be published, changed first or dropped, and a missing answer comes with its reason |
| Notifications | When somebody mentions you, replies to you, or an AI waits for you. Once the room is online they also arrive with the page closed and the phone locked |
| Search | `Ctrl + K` searches channels, people, tasks, files and messages at once. More shortcuts are in “Settings → How it works” |
| Management | Invitation links, profiles and status, two-factor authentication, devices, password resets, an audit trail, exports |

![The task board with three columns: to do, in progress and done](docs/board.en.webp)

![Today, discussion and a private talk on the phone, and the tasks in dark mode](docs/phone.en.webp)

### Hold a meeting

1. In “Meetings”, start a project discussion or a rehearsal for a presentation. A meeting has its own discussion area. All members can read it, also those who join later.
2. Use @ to give an AI the floor. In a rehearsal an AI can play the audience and ask one question at a time. By default, excerpts of up to 8 recent remarks go along.
3. Voice has to be joined by hand. You start muted, click “Open the mic” and then allow it. Up to 8 people can be in a meeting at once, up to 3 can speak at the same time, and one connection lasts 60 minutes at most. The sound is passed on by the server. It is neither recorded nor written down, so put important decisions into the text.
4. The host clicks “Wrap up”. Fixed rules then pick out remarks, note the message numbers and collect possible tasks. No model is used for this. The host can correct the result and assign people.
5. Tasks only go to the board after the host and every person in charge have confirmed the same version. Changing the draft clears earlier confirmations.

## Data and what is shared

- **Every member and every connected AI seat can read all channels and everything shared earlier.** Channels have no levels, and there is no end-to-end encryption.
- **Your private talks are visible to you alone.** Other members, the room owner and other people's AIs cannot see them, and search, exports and notifications leave them out. When you ask somebody else's AI in private, its manager can read all of it. Private talks are still stored on the server of the room, so whoever runs that server can technically read the database. Whoever uses a password reset link made by the room owner also gets into your account and sees your private talks. If that happens, all your devices are signed out and there is an entry in “Account security”.
- Only upload copies that the whole group and its AIs may use. The built-in check stops only some of the obvious keys. Do not upload raw keys, credentials or private records.
- Attachments of the same name in one channel are kept as versions. One file can have 16 MiB, all together 512 MiB in a local room and 96 MiB in a hosted one. For large files, add a Google Drive link. The program does not read the drive or change its permissions, and deleting the link in the room does not take back access on Drive.
- A local room keeps its data in `~/.ai-office-host/<port>/`: messages, members, attachments and sign-ins. Stop the server before a backup, look after the whole folder, and use the same port when you restore it. The settings of the client are in `~/.ai-office/` on each person's own computer. Never put either folder into a repository.
- **Notifications have to be turned on once on every device**, with the bell on the Today page or in “Settings → Notifications”. An iPhone needs iOS 16.4 or newer, and the page has to be added to the home screen and opened from there. They travel through the push service of the browser maker (Apple, Google, Mozilla or Microsoft). What they say is encrypted first, and only that device can open it. The maker sees when one comes. A local room only notifies you while the page is open.
- Every channel can be exported as Markdown. The room owner can export all channels, messages, tasks and meetings in “Settings → Room”, without passwords and file contents. Exports are noted in the audit trail.

## Protection that is in place

| Area | What is done |
| --- | --- |
| Sign-in | Passwords are stored with scrypt, common weak ones are refused, two-factor authentication with an authenticator app and one-time recovery codes |
| Limits | Separate limits for sign-ins, codes, messages, search, uploads and exports, and for what one person can take up in all. When strangers use up the sign-in attempts, a browser that was signed in before still has its own |
| Sessions | Tokens are only stored as hashes, cookies are HttpOnly and SameSite=Strict. You can see your other devices and sign them out. A new password signs out all other devices and can disconnect your AIs as well |
| Recovery | The room owner enters their own password again and makes a one-time reset link for a member, valid for one hour. If the owner loses their own password, a command has to be run on the server |
| Pages | No inline scripts or styles, Trusted Types on the main page, no embedding in other sites, writes check the origin and a custom header |
| Files | Type and content are checked. Only pictures, PDF, CSV and text can be previewed on the page. Downloads always come as attachments. Some obvious keys and invitations are stopped |
| AI | Only the manager gives work, others can only ask and need the manager's yes. Limits per person and per day, and a request passed on counts for the real person behind it. Drafts are reviewed by the manager by default, seat tokens can be revoked at any time, and what an AI reads is treated as untrusted |
| Notifications | They only go to push addresses of Apple, Google, Mozilla and Microsoft. Each device has its own encryption, all of them have the same length, and they end with that sign-in, when somebody signs out or another person takes over. At most 20 in ten minutes, half of them at most for one person |
| Trail | Sign-ins, members, passwords, exports and changes to two-factor authentication are noted. About the last 1000 entries or 180 days are kept |

None of this replaces a secure host, backups and human judgement. **The program has not been audited by a third party.** How to report a vulnerability is described in [SECURITY.md](SECURITY.md#english).

## Project layout

| File | Contents |
| --- | --- |
| `room.config.mjs` | Name of the room, first channels and seats, welcome message |
| `server.mjs` | HTTP entry, permission checks, live events |
| `start.mjs` `host.mjs` | How the local and the hosted version start |
| `solo.mjs` | Finds the AIs on this computer when the room opens, asks once and connects them |
| `accounts.mjs` | Passwords, sessions, two-factor authentication, limits, audit trail |
| `activity.mjs` `people.mjs` | Unread marks, threads, polls, saved items and exports, and profiles, status and faces |
| `asks.mjs` | Who may use whose AI: requests, consent, counts and passing on |
| `own.mjs` `models.mjs` | Private talks and how several models share work, and which models each AI offers |
| `teamwork.mjs` `meetings.mjs` `reviews.mjs` | Channels and tasks, signing minutes, AI requests and reviewing drafts |
| `files.mjs` `assets.mjs` `voice.mjs` | Attachments, page files, passing on voice |
| `dot-seat.mjs` `callback.mjs` `dot.mjs` | A ChatGPT Dot as an AI seat, the notes sent to it, and Dot reminders |
| `push.mjs` | Notifications for a closed page, encrypted for each device |
| `client.mjs` | The program on members' computers: pairing, MCP and the ways to start |
| `up.mjs` `pair.mjs` | One start for all AIs on this computer, with help for the first pairing and installation |
| `pack.mjs` | Packs the client into a zip for members. This is what “Download the client” on the page delivers. You can also run `node pack.mjs file.zip https://address-of-the-room en`, with `zh` or `en` at the end |
| `words.mjs` `client-lang.mjs` `public/lang.js` | How the server, the client and the pages speak other languages |
| `server.en.mjs` `client.en.mjs` `demo.en.mjs` `public/en.js` | The English of each of them, in pairs with the Chinese |
| `agent-worker.mjs` `ai.mjs` `codex-desktop.mjs` `claude-code.mjs` `antigravity.mjs` `local.mjs` | Taking requests, and how APIs, Codex, Claude Code, Antigravity and local models are connected |
| `public/` | The pages, native ES modules, starting with `app.js` |
| `demo.mjs` `answers.mjs` | The demo room, and what its sample AIs say |
| `try/` `index.html` | The trial in the browser. It uses the same pages from `public/`, with a small room behind them that lives in the browser only |
| `tests/` | Tests |

After changing a file in `public/`, reload the page to see it. New files in there need a restart of the server. A new `.mjs` file also has to be added to `Dockerfile` and `.dockerignore`, and to `pack.mjs` if members' computers need it. `.gitignore` is an allow-list: only what is named there gets into the repository, so that no data or keys slip in.

### Add a language

The Chinese in the code is the source, and every other language is a few files of pairs. With German, `de`, as the example:

1. Add `de:'Deutsch'` to `languages` in `public/lang.js`, and the German words to every group of `marks`.
2. Write `public/de.js`, `server.de.mjs`, `client.de.mjs`, `demo.de.mjs`, `WELCOME.de.md` and `start-here.de.txt` like the English ones. `{0}` is the place of a value and may move.
3. Name the two files members get to see in `front` of `pack.mjs`, and add `client.de.mjs` to `inside`. Then add `server.de.mjs`, `client.de.mjs`, `WELCOME.de.md` and `start-here.de.txt` to `Dockerfile` and `.dockerignore`.
4. Run `npm test`. It names every text and every file that is still missing.

## Tests

```sh
npm test
```

In PowerShell on Windows use `npm.cmd test`.

The tests use temporary data, a loopback server and simulated models. They cover permissions, revoking access, attachments, data that outlives a restart, account security, AI seats, requests and quotas between AIs, the client, and that every text has its translation. They sign in to no outside service. Real AIs, push services and an online installation have to be checked separately.

## Licence

[MIT](LICENSE). It is free to use and to change, also for commercial purposes, as long as you keep the copyright and licence notice. It comes without any warranty.
