FROM node:24-bookworm-slim
WORKDIR /app
COPY host.mjs server.mjs server.en.mjs words.mjs room.config.mjs accounts.mjs activity.mjs people.mjs assets.mjs files.mjs dot.mjs dot-seat.mjs callback.mjs push.mjs pack.mjs reviews.mjs asks.mjs models.mjs own.mjs teamwork.mjs meetings.mjs voice.mjs WELCOME.md WELCOME.en.md ./
# Not run here. pack.mjs hands these to the members as one zip.
COPY Connect-All.cmd start-here.txt start-here.en.txt CLIENT.md CLIENT.en.md WORKER.md WORKER.en.md AI.md AI.en.md agent-worker.mjs ai.mjs claude-code.mjs client.en.mjs client-lang.mjs client.mjs codex-desktop.mjs antigravity.mjs local.mjs pair.mjs up.mjs ./
COPY public/ ./public/
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "host.mjs"]
