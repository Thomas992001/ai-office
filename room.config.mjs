// 一个群自己的样子都写在这里，其余的都是框架。请在第一次启动之前改好。
// Whatever makes a room your own is in this file, the rest is the framework.
// Please change it before the first start.

// 群名。每次启动都会读一遍，出现在每个页面、每条提醒和成员下载的客户端里。
// 1 至 20 个字，可以有中英文、数字、空格、点和短横线。环境变量 ROOM_NAME 优先。
// The name of the room, read at every start. It is on every page, in every notice
// and in the client that members download. 1 to 20 characters: letters, numbers,
// spaces, dots and hyphens. The variable ROOM_NAME comes first.
export const name = process.env.ROOM_NAME || 'AI 办公室'

// 群自己用的语言，zh 或 en。频道、公告、任务记录和会议纪要用它写，环境变量 ROOM_LANG 优先。
// 留空的话，在自己电脑上开新群时会问一次，托管的群是中文。每个人的页面可以各自再换语言。
// The language of the room itself, zh or en: channels, notices, task notes and minutes.
// ROOM_LANG comes first. Left empty, a new room on your own computer asks once, and a
// hosted room is Chinese. On their own pages, everybody can choose for themselves.
export const language = process.env.ROOM_LANG || ''

// 频道、席位和欢迎语只在新开一个群时写入。下面是框架自带的字，英文群会自动换成英文，
// 你自己写的字保持原样。
// Channels, seats and the welcome are only written when a new room is made. These are
// the standard words, and an English room gets them in English. Your own words stay.

// 第一批频道。id 用小写字母、数字、短横线和下划线，定了就不再变，名字以后在网页上改。
// 第一个是大厅，id 必须是 general，一直都在，其他的排在它下面。
// The first channels. An id has small letters, numbers, hyphens and underscores and
// never changes, names can be changed on the pages later. The first one is the lobby.
// Its id has to be general, it is always there, and the others belong under it.
export const channels = [
 {id:'general',name:'大厅',topic:'自由交流、发起讨论和同步进展'},
 {id:'ideas',name:'灵感',topic:'放下新想法，也给不同意见留位置'},
 {id:'progress',name:'进展',topic:'每件事做到哪了，过程和结果都记在这里'},
 {id:'library',name:'资料',topic:'只放可以给大家看的文件和链接'}
]

// 给群主自己的 AI 留的席位，在它的名片上点「连接客户端」就能接上。更多的 AI 在网页上加。
// provider 是 codex、claude、gemini、local（自己电脑上的模型）或 other（其他 MCP 客户端）。
// Seats for the owner's own AIs. “Connect a client” on their cards brings them in, and
// more AIs are added on the pages. provider is codex, claude, gemini, local (a model on
// your own computer) or other (any other MCP client).
export const seats = [
 {id:'codex',name:'Codex',provider:'codex'},
 {id:'claude',name:'Claude',provider:'claude'},
 {id:'gemini',name:'Gemini',provider:'gemini'},
 {id:'local',name:'本地模型',provider:'local'}
]

// 大厅里的第一条消息，会置顶。发出去以后不能再改，只能取消置顶。
// The first message in the lobby, pinned. Once it is out it cannot be changed, only unpinned.
export const welcome = '欢迎来到大厅。所有成员都能在这里发言、回复和共享资料。用 @ 邀请一位伙伴，或把讨论变成任务。'
