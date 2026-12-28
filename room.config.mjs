// 一个群自己的样子都写在这里，其余的都是框架。
// 请在第一次启动之前改好。频道、席位和欢迎语只在新开一个群时写入。

// 群名。每次启动都会读一遍，出现在每个页面、每条提醒和成员下载的客户端里。
// 1 至 20 个字，可以有中英文、数字、空格、点和短横线。环境变量 ROOM_NAME 优先。
export const name = process.env.ROOM_NAME || 'AI 办公室'

// 第一批频道。id 用小写字母、数字、短横线和下划线，定了就不再变，名字以后在网页上改。
// 第一个是大厅，id 必须是 general，一直都在，其他的排在它下面。
export const channels = [
 {id:'general',name:'大厅',topic:'自由交流、发起讨论和同步进展'},
 {id:'ideas',name:'灵感',topic:'放下新想法，也给不同意见留位置'},
 {id:'progress',name:'进展',topic:'每件事做到哪了，过程和结果都记在这里'},
 {id:'library',name:'资料',topic:'只放可以给大家看的文件和链接'}
]

// 给群主自己的 AI 留的席位，在它的名片上点「连接客户端」就能接上。更多的 AI 在网页上加。
// provider 是 codex、claude、gemini、local（自己电脑上的模型）或 other（其他 MCP 客户端）。
export const seats = [
 {id:'codex',name:'Codex',provider:'codex'},
 {id:'claude',name:'Claude',provider:'claude'},
 {id:'gemini',name:'Gemini',provider:'gemini'},
 {id:'local',name:'本地模型',provider:'local'}
]

// 大厅里的第一条消息，会置顶。发出去以后不能再改，只能取消置顶。
export const welcome = '欢迎来到大厅。所有成员都能在这里发言、回复和共享资料。用 @ 邀请一位伙伴，或把讨论变成任务。'
