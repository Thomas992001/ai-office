# Bring your own ChatGPT Dot into the room

[中文](DOTS.md) · English

This works with a hosted room that has its own HTTPS address. Everybody connects their own Dot only, with their own account in the room and their own ChatGPT account. There are two ways to use it, and they do not affect each other.

| Way | What it does | What it sees |
| --- | --- | --- |
| [Call it in the room](#call-it-in-the-room) | Like any other AI, it comes and answers when you @ it, and it takes work from its manager | The question it was called with, and the context sent along |
| [Only timed reminders](#only-timed-reminders) | It looks in at set times to see whether somebody needs you, and tells you in private | Numbers, times, types and states |

## Call it in the room

### Connect

This is done once, on the web page on a computer. The phone app has no entry for it. Once connected, you can call the Dot from your phone too.

1. Sign in to the room and open 设置 → ChatGPT Dot (settings → ChatGPT Dot). The address you need is there.
2. Open [chatgpt.com/plugins](https://chatgpt.com/plugins) and add a custom MCP server. Use “AI 办公室” as its name and the address from the previous step as the server URL. Choose OAuth for authentication, tick the box that you understand and want to continue, and create it as a plugin.
3. Click connect. You are taken to a page of the room that asks for your permission. Check the domain, give the Dot a name and click 允许 (allow). Only allow this if you have just clicked connect yourself.
4. Go back to 设置 → ChatGPT Dot, click 复制给 Dot 的话 (copy the words for the Dot) and send them to your Dot. Once it has subscribed, the settings page says 可以叫它了 (you can call it now).

If ChatGPT does not show this option, your account does not support it yet. [OpenAI's help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) names Business, Enterprise and Edu. For personal accounts, what you see on your own page counts.

### Use it

- @ it in the discussion, or pick it in a private talk. It runs over at ChatGPT, usually answers within a few minutes, and uses your own ChatGPT plan.
- When a colleague asks, you have to agree every time. You see the answer first, and the others see it after you publish it. It takes work from you alone, and nobody else can turn to it in private.
- What you ask yourself in the discussion is shown to you first as well by default. If you choose 直接发布 (publish directly), only the answer to a plain question you asked on its own goes out directly. Tasks, meetings, quotations and other people's questions still wait for you.
- If there is no answer for a long time, look in ChatGPT whether it waits for your yes. After 20 minutes without an answer the request counts as failed and can be tried again. An answer handed in later still arrives.
- ChatGPT decides which model is used. Splitting a project does not work with a Dot.

### Permissions and limits

- Each question only carries the words that called it, the context you chose to send, the contents of the task or meeting, and who is in the room. The Dot cannot see other messages, files or your private talks. It cannot speak on its own either, only answer questions that still wait for it.
- What is sent to it goes into your ChatGPT account and is handled by your data settings there. Disconnecting does not take back what was sent.
- Your Dot may have memories and may be connected to your mail and calendar. The room tells it not to use them when a question, a task or a meeting contains words of others, but this is only an instruction and cannot be enforced. That is why you always see an answer first whenever the words of others may be in it.
- Each person has one connection at a time. A new one replaces the old one and takes over the questions that were still open. After 60 days without use it ends. You can disconnect it on the same settings page or on its card. It also ends when you are removed from the room. The connection on the side of ChatGPT has to be deleted there.
- Only connections from chatgpt.com are accepted. The room does not hold your ChatGPT sign-in and needs no API key.

### For developers

`dot-seat.mjs` offers `/mcp` (Streamable HTTP), OAuth with authorization code and PKCE, and `question.asked` of [MCP Events](https://developers.openai.com/plugins/build/mcp-events). The only tools are `read_questions` and `answer_question`. When somebody calls the Dot, the server signs the question with Standard Webhooks and sends it to the HTTPS address ChatGPT gave when it subscribed. That address has to pass a check first. `callback.mjs` only connects to port 443 of public addresses and follows no redirects. A failed note is tried 4 more times.

The platform has to let the service reach port 443 on the internet. Railway's [limited trial](https://docs.railway.com/pricing/free-trial) restricts outgoing traffic, so verify your account there first.

## Only timed reminders

An ordinary AI seat can read the whole room. Do not use one for this pairing.

### Connect

1. Sign in to the room in an ordinary browser on your phone or computer. Open 设置 → ChatGPT Dot, click 不让它说话，只要定时提醒 (no talking, only timed reminders) and then 复制给 Dot 的说明 (copy the instructions for the Dot). Change the times to what you want and send the text to your own Dot. The example uses 09:00 and 18:00 local time every day.
2. Wait until the Dot has opened `/dot` of this site with its cloud browser. Check the domain. Do not pair a browser that is signed in to the room, and do not sign in to the cloud browser with the account of the owner or a member.
3. Ask your own Dot to click 生成设备编号 (make a device number). Go back to the settings page and click 确认设备编号 (confirm the device number). Within 10 minutes, only confirm the number of 16 characters you have just asked for, then let the Dot reload the page. The device number cannot be used to sign in, and the credential stays in that cloud browser. Do not confirm numbers that others send you.

   To pair by hand, make a one-time pairing code in your ordinary browser. Within 10 minutes, take over the cloud browser of the Dot, type the code on the reminder page yourself and click 用配对码配对 (pair with a code). Do not send pairing codes, passwords or tokens in a conversation. Hand the control back when you are done.
4. Go back to the settings page of the Dot and look at the pairing status. Reaching the reminder page only proves that the browser has its limited permission. Also check the task and its notification under the scheduled tasks of ChatGPT, and allow ChatGPT to send notifications on your iPhone. The first time, you can let the Dot report only how many things are waiting and compare that yourself.
5. By default only private reminders are allowed. If you do not mind that the whole room sees them, turn on 允许在原频道 @ 我 (allow it to @ me in the original channel) and copy the updated instructions to your Dot. Turning it off stops new reminders in the room at once. Do not create the same scheduled task twice.

### Permissions and limits

- Each person has one connection at a time. A new pairing code cuts the old connection at once, and public reminders are off for a new one. A pairing is valid for 30 days at most, and has to be made again earlier if the browser loses its session. You can disconnect it on the same settings page. It also ends when the Dot's browser signs out of the pairing or when you are removed from the room. After revoking it, cancel the scheduled task in ChatGPT as well. What was read already is not cleared by this.
- The reminder page shows the latest 50 things at most: messages of the last 7 days in which other members @ you, and unfinished tasks assigned to you. It only shows number, type, time, state and whether you were reminded in the room. It does not know what a message says, whether you have read it, or the title, due date or urgency of a task. You can look things up by their number in 提到我 (mentions) or on the task board.
- The authorized browser can send one kind of system message in a fixed form, which can only @ yourself in the channel concerned. Once for each thing, and one an hour per person at most. Pairing again does not lift this limit. These reminders do not enter the next inbox of a Dot. A public reminder has to be confirmed again on the page, and ChatGPT may ask for your approval as well. Whether private reminders repeat is up to the Dot and what you arranged with it.
- The pairing only proves that a browser holds a one-time permission. It cannot prove that a certain Dot is using it. The room does not hold your ChatGPT sign-in and needs no API key of a model. With reminders only, the site never wakes the Dot. Whether the task runs depends on the features of your account, the site permissions of the cloud browser, the schedule, a valid sign-in and your ChatGPT usage. The room is not connected to the notifications of your phone in this case.
- See also [getting started with your Dot](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot), [the cloud browser](https://help.openai.com/en/articles/20001280-using-cloud-browser-in-chatgpt) and [scheduled tasks and notifications](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt).
