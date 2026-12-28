# 安全说明 · Security

中文 · [English](#english)

## 发现漏洞

请不要在公开的 Issue 里写细节。在仓库的 **Security** 页点 **Report a vulnerability**，内容只有维护者看得到。没有这个按钮时，发一条不含细节的 Issue，请维护者提供私下联系的方式。

请写明版本或提交编号、怎样重现、能造成什么影响。用自己开的群测试，不要动别人的群和数据。

## 哪些算漏洞

- 没有登录就能读到消息、文件或成员资料
- 普通成员拿到群主的权限，或者读到别人的私聊
- 没有得到主管同意，就动用了对方的 AI 或额度
- 网页脚本注入、绕过来源核对、会话或令牌泄露
- 上传的文件在页面里执行，或者服务器被引去访问内网地址

## 哪些是已知的设计

- 所有成员看得到全部频道，没有端到端加密。能读到服务器磁盘的人读得到数据库。
- 能用本机系统账户的人，可以进入这个账户开的本机群。能进入容器的人，可以重置群主口令。
- 群主可以给成员生成重置口令链接，谁用了它就能进那个账号。对方的设备会全部退出登录，「账号安全」里有记录。
- 对 AI 的文字要求（只聊工作、不泄露资料）靠模型自己判断，不是安全边界。
- 密钥检查只能认出一部分常见的格式。

程序没有经过第三方安全审计。

## English

### Report a vulnerability

Please do not write any details in a public issue. On the **Security** page of the repository, click **Report a vulnerability**. Only the maintainers can read it. If the button is not there, open an issue without details and ask the maintainers for a private way to reach them.

Say which version or commit it is, how to reproduce it and what it can lead to. Test with a room of your own, never with other people's rooms or data.

### What counts as a vulnerability

- Reading messages, files or member profiles without signing in
- An ordinary member who gets the permissions of the room owner, or reads somebody else's private talks
- Using somebody's AI or quota without the consent of its manager
- Script injection into the pages, getting around the origin check, or leaked sessions or tokens
- An uploaded file that runs inside the page, or a server that can be led to internal network addresses

### What is known and intended

- All members can see every channel, and there is no end-to-end encryption. Whoever can read the disk of the server can read the database.
- Whoever can use the system account of a computer can enter the local room opened by that account. Whoever can enter the container can reset the password of the room owner.
- The room owner can make a password reset link for a member, and whoever uses it gets into that account. All devices of that person are signed out, and there is an entry in 账号安全 (account security).
- Instructions for AIs in words (talk about work only, do not give away material) rely on the judgement of the model. They are no security boundary.
- The check for keys only recognises some common formats.

The program has not been audited by a third party.
