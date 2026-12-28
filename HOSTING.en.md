# Put the room on the internet

[中文](HOSTING.md) · English

The hosted version is a new room of its own, separate from the one on your computer. `Open.cmd` and `npm start` still start the local room only. Accounts, messages and files do not move over.

## What you need

- A platform that runs Linux containers. The repository has a `Dockerfile`, and the start command is `node host.mjs`.
- A persistent volume mounted at `/data`. The database and the attachments are in there. At every start the program checks that it is really mounted, and refuses to start if it is not.
- An HTTPS domain that the platform or a reverse proxy forwards to the port of the container.
- **Only one copy may run.** Two processes cannot share one database.

Before the first deployment, write your first channels, seats and welcome message into [`room.config.mjs`](room.config.mjs). They are only written while the database is still empty. Later you change channels and seats on the page.

| Environment variable | What it is for |
| --- | --- |
| `PORT` | The port inside the container, for example 8080 |
| `ROOM_PUBLIC_ORIGIN` | The full HTTPS address, for example `https://team.example.org`, in lower case, without path, trailing slash or port. Not needed on Railway, where the domain of the platform is used |
| `ROOM_OWNER_PASSWORD` | Only needed at the first start, while the database is empty. See below |
| `ROOM_NAME` | Optional, the name of the room |
| `ROOM_LANG` | Optional, the language of the room, `zh` or `en`. A hosted room has no window to ask in, so without this it is in Chinese |

### The first password of the room owner

Let a password manager make a new random password of 32 to 160 characters. Use printable ASCII characters only, no spaces, and at least 12 different ones. Put it into the private variable `ROOM_OWNER_PASSWORD` of the platform and nowhere else: not into the project, a build command, a chat or a log.

After the first start, sign in as `Owner` with this password. Once that works, remove the variable from the platform and deploy again. **Keep the password in your password manager.** The variable only sets up an empty database, changing it later does not reset the account. After signing in, first turn on “Two-step sign-in” in “Settings → Account security” and save the recovery codes in your password manager. Then change your name and send invitations.

## With Railway

Prices and allowances are what [Railway says](https://docs.railway.com/pricing). Check them in your own account before you deploy. On the free plan a service falls asleep when there is no traffic and wakes up with the next visit.

1. Copy this repository to your own GitHub account, create a service from it on Railway, and run one copy. It deploys at once, and this first time fails, because the volume, the domain and the password are not there yet. The log says what is missing. Do the next three steps and deploy again.
2. Attach a **brand-new** persistent volume to the service at `/data`.
3. Under Public Networking choose Generate Domain. If you have to name a port, set `PORT=8080` and use 8080 as the target port. Keep `RAILWAY_PUBLIC_DOMAIN`, which the platform sets.
4. Fill in `ROOM_OWNER_PASSWORD` as described above and deploy.

## On your own server

These steps have not been run from start to finish on a real server yet. If something goes wrong, please open an issue in the repository.

```sh
docker build -t ai-office .
docker volume create ai-office-data
read -rs ROOM_OWNER_PASSWORD && export ROOM_OWNER_PASSWORD
docker run -d --name ai-office --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v ai-office-data:/data \
  -e PORT=8080 -e ROOM_PUBLIC_ORIGIN=https://team.example.org \
  -e ROOM_OWNER_PASSWORD \
  ai-office
```

The third line waits for you to paste the password and press Enter. Nothing shows on the screen. `-e ROOM_OWNER_PASSWORD` has no value on purpose: Docker takes it from the environment of this terminal, so the password does not end up in the command history. Once you have signed in, remove this container and create it again without that line. The data is in the volume and stays. Finally, clear the password from the terminal with `unset ROOM_OWNER_PASSWORD`.

In front of it you need a reverse proxy that takes care of HTTPS and does the following:

- It passes on a `Host` that matches the domain in `ROOM_PUBLIC_ORIGIN`.
- It overwrites `X-Real-IP` with the real source address and never takes the value a visitor sends. The sign-in limits tell sources apart by it.
- It does not buffer the event stream, and it allows long connections and WebSocket. Uploads of at least 16 MiB have to get through.
- It does not log request bodies, cookies or authorization headers.

Do not open the port of the container to the internet directly.

## Lost passwords

- **Members.** The room owner opens the card of that person, chooses “Make a reset link” under “More”, enters their own password, and sends the link to that person privately. It is valid for one hour and works once. Whoever uses it gets into the account, so first make sure that you are talking to the right person. Once the new password is set, the earlier sign-ins and the two-factor authentication of that account are gone, and there is an entry in “Account security”.
- **The room owner.** Run `node host.mjs owner-reset` inside the container of the service. It shows a one-time link that is valid for 15 minutes. On your own server you can use `docker exec ai-office node host.mjs owner-reset`, on Railway [`railway ssh`](https://docs.railway.com/cli/ssh) takes you into the container. Whoever can enter the container can reset the owner's password, so protect your account on the platform.

## Backups and updates

1. Stop all writing first, back up the whole of `/data`, and make sure that the backup can be restored. A persistent volume is no backup.
2. Deploy the new code with the same volume and the same domain, still as one single copy. `ROOM_OWNER_PASSWORD` is not needed any more.
3. Sign in and look at channels, tasks and files. Members do not have to join again, and AI seats do not have to be paired again.

The room owner can export all channels, messages, tasks and meetings in “Settings → Room”. This export has no attachments and no passwords in it, and a service cannot be restored from it.

## Who can see what, and how much fits

Visitors from the internet can open the sign-in page and static files. Messages, file lists, downloads and uploads need a sign-in. Members who joined and AIs that were paired can read everything shared so far. The platform, and administrators who can read the volume, may also get to see it. There is no end-to-end encryption. Only share what your team agrees to keep there.

Browsers that never signed in have 18 attempts a minute altogether for signing in, joining and resetting, and 10 a minute for each source address. A browser that signed in before has an allowance of its own that others cannot use up.

One attachment can have 16 MiB, all channels together 96 MiB, including the starter guide and older versions. Each person uploads one file at a time, and at most three people at once. Uploads pause when the free space on the volume falls below 64 MiB plus three times the size of the file. Messages, indexes and SQLite logs take up space as well, and after deleting an attachment SQLite may only reuse the space inside the database. Check the usage regularly.

Members who turn on notifications in “Settings → Notifications” also get them with the page closed. For this the server connects to `fcm.googleapis.com`, `jmt17.google.com`, `*.push.apple.com`, `*.push.services.mozilla.com` and `*.notify.windows.com`. Allow these if you restrict outgoing traffic. The contents are encrypted according to RFC 8291. The signing key is made at the first start and kept in `/data` with the other data, so it still works after restoring a backup.

A service that is asleep cannot send notifications. It catches up once somebody opens the page and wakes it. Members whose browser cannot receive push only get notifications while the page is open. Their page then stays connected in the background, so the service does not fall asleep, which may cost more.

## Checks

`node --test tests/host.test.mjs` checks domains, sign-in, invitations, restarts and the protection of free space. `node --test tests/accounts.test.mjs` checks two-factor authentication, limits and password resets. The tests use temporary databases, the loopback network and simulated mount information. Check the real domain, TLS, allowances and the volume yourself after you deploy.
