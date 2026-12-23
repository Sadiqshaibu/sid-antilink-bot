# SID Anti-Link Bot

A free WhatsApp group moderation bot for Sadiq's SID-UPDATE WhatsApp
group. When a normal member posts a link, the bot **deletes the
message for everyone**. It warns the sender on their 1st deleted
link, then again on every 5th after that (6th, 11th, 16th, ...),
each time with a **different warning message** — and deletes
silently in between, so the bot never looks like it is spamming
the group:

> ⚠️ @2348012345678, links are not allowed in this group. Please don't post links here.

Warning counts are kept per person per group in Redis, so they
survive redeploys.

Group admins and Sadiq (the owner) are exempt — their links stay.
Sadiq's own links are whitelisted, so the channel, his personal DM and
the WhatsApp group invite link are never deleted.

## ⚠️ Read this first — ban risk

This bot uses **Baileys**, an unofficial open-source WhatsApp Web
library. It is **not** Meta's official WhatsApp API, and WhatsApp can
ban any number that uses unofficial automation.

- **NEVER link this bot to Sadiq's main WhatsApp number.** Sadiq's
  main account was already suspended once (December 2026).
- **Use a spare number for the bot** — a second SIM, or a number that
  can afford to be banned. If the bot number gets banned, the group
  loses the bot, but Sadiq's main account stays safe.
- The bot only reads messages in the groups listed in
  `ALLOWED_GROUP_JIDS`. It reads nothing else.

## What it detects as a link

- `http://` / `https://` URLs, `www.` links
- Bare domains: `example.com`, `t.me/...`, `wa.me/...`,
  `chat.whatsapp.com/...`, `bit.ly/...`, ...
- Links inside longer messages, and links in photo/video captions.

It deliberately does **not** trigger on emails (`test@example.com`),
version numbers (`version 2.0`), times (`10.30`), file names
(`file.txt`) or bare IP addresses. All of this is covered by unit
tests in `tests/links.test.js`.

## How it works

- **Stack:** Node.js 20+ (ESM) + Baileys 7.2.4 (`baileys` on npm) +
  `redis` client. No browser, no Puppeteer — Baileys speaks the
  WhatsApp multi-device protocol over WebSocket.
- **Hosting:** Render free web service (see `render.yaml`). The
  health endpoint `GET /health` returns
  `{"ok": true, "service": "sid-antilink-bot"}`.
- **Session:** the WhatsApp login is saved in the shared Redis store
  (`leon-memory`, keys under `antilink:auth:*`), so a redeploy does
  **not** force a fresh QR link. Without `REDIS_URL` it falls back to
  a local `./auth` folder (dev only — Render's disk is wiped on
  redeploy).
- **Baileys 7 notes:** this version is ESM-only and needs Node 20+.
  `useMultiFileAuthState` is deprecated in v7, so this project
  implements its own Redis auth state (`src/auth-redis.js`) following
  the same shape. `printQRInTerminal` was removed in v7 — the QR is
  printed from the `connection.update` event instead. Pairing-code
  linking works via `requestPairingCode`.

## Environment variables

| Variable | Required | What it is |
|---|---|---|
| `ALLOWED_GROUP_JIDS` | yes | Group JIDs to watch, comma-separated, e.g. `120363012345678@g.us`. Empty = the bot watches nothing. |
| `OWNER_JIDS` | yes | Sadiq's JID(s), e.g. `2348012345678@s.whatsapp.net`. Exempt even if not a group admin. |
| `REDIS_URL` | yes (prod) | Internal connection string of the shared `leon-memory` Redis store. Unset = local auth folder (dev only). |
| `WHITELIST` | no | Links that are never deleted. Default: `t.me/SiDUpdatE,t.me/SiDUpdatE_TG,chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH`. |
| `PAIRING_NUMBER` | no | Digits-only phone number for pairing-code linking instead of QR, e.g. `2348012345678`. |
| `AUTH_DIR` | no | Local auth folder when `REDIS_URL` is unset. Default `./auth`. |
| `PORT` | no | Health server port. Render sets it. Default `3000`. |
| `LOG_LEVEL` | no | `info` (default), `debug`, `warn`, `error`. |
| `DISABLE_WHATSAPP` | no | Set to `1` to run the health server only (smoke tests). |

## Deploy on Render

1. Sadiq creates the GitHub repo (public, e.g.
   `Sadiqshaibu/sid-antilink-bot`) and adds it to the Muse GitHub App
   installation — same as the Telegram bots. Then the code is pushed.
2. Render dashboard → **New → Blueprint** → pick the repo → Apply.
   `render.yaml` creates only the web service `sid-antilink-bot`
   (free, Oregon). It creates **no** new Redis store: Render allows
   only one free Key Value instance and `leon-memory` already holds
   that slot. The bot shares it (keys under `antilink:*`).
3. In the service's **Environment** tab, set by hand:
   - `REDIS_URL` — copy `leon-memory`'s **internal** connection string
     from its Render dashboard page.
   - `ALLOWED_GROUP_JIDS` — the group JID(s) (see below).
   - `OWNER_JIDS` — Sadiq's JID.
   - `PAIRING_NUMBER` — only if linking by code instead of QR.
4. **Manual deploy** (Render does NOT auto-deploy on push): after
   every push, open the service in the Render dashboard and press
   **Manual Deploy → Deploy latest commit**.
5. A keep-alive ping of `/health` every 10 minutes keeps the free
   service awake (same cron pattern as the other SID bots).

## Link the spare number (first start only)

Do this with Sadiq live — it needs his spare phone in hand.

1. Deploy, then open the service **Logs** in Render.
2. **QR code:** a QR code prints in the logs. On the spare phone:
   WhatsApp → **Linked devices → Link a device** → scan the code.
   The bot logs `WhatsApp connected`.
3. **Pairing code instead:** set `PAIRING_NUMBER` to the spare
   number (digits only, with country code) before deploying. The logs
   print an 8-digit code — on the phone: **Linked devices → Link
   with phone number** → enter the code.
4. The session is saved to Redis. Later redeploys reconnect
   automatically with no QR. If the phone unlinks the device
   (Linked devices → remove it), the bot wipes the saved session and
   prints a fresh QR/code on its own.

## Add the bot to the group as admin

The bot can only delete other people's messages if it is a group admin.

1. On the spare phone (or Sadiq's phone), open the SID-UPDATE group.
2. Add the bot's number as a member (Group info → Add members).
3. Make it an admin: Group info → tap the bot's number → **Make group admin**.
4. Make sure `ALLOWED_GROUP_JIDS` contains this group's JID, then
   redeploy (or restart) the service.

## How to find a group's JID

Easiest way: after the bot is linked and running, add it to the group
first — it logs every group JID it sees. Or:

1. Open the group on WhatsApp Web in a browser.
2. The URL contains the group ID; the JID is `<id>@g.us`.
3. Or ask in the group: the bot logs `watching groups` on startup
   with the configured JIDs — if a JID is wrong the bot simply
   ignores that group.

A group JID looks like `120363012345678@g.us` (long digits + `@g.us`).
A person's JID looks like `2348012345678@s.whatsapp.net`
(country code + number + `@s.whatsapp.net`).

## Test it (do all four)

Do these in the group, with a second account as the "member":

1. **Member posts a bad link** — e.g. `check google.com`. Expect:
   the message disappears for everyone, and the bot posts
   `⚠️ @<number>, links are not allowed in this group. Please don't post links here.`
   with the sender tagged/mentioned.
2. **Same member posts another bad link** — Expect: the message
   disappears, but the bot says nothing (silent delete).
3. **Same member keeps posting links until their 6th deleted link**
   — Expect: the bot warns again, with a *different* message
   (`⚠️ @<number>, links are not allowed in this group. Your message was deleted.`).
4. **Member posts a whitelisted link** — e.g. `t.me/SiDUpdatE`.
   Expect: nothing happens, the message stays.
5. **An admin posts a link** — e.g. `google.com`. Expect: nothing
   happens, the message stays.
6. **Sadiq posts a link** — Expect: nothing happens, the message stays.

Then leave it running. If a link ever stays up, check the Render
logs: `failed to delete link message` means the bot is not an admin
in that group.

## Troubleshooting

- **Bot does nothing:** check `ALLOWED_GROUP_JIDS` has the right JID
  (it must end in `@g.us`), and that the service is deployed and the
  logs show `WhatsApp connected`.
- **Links stay up:** the bot is probably not a group admin. Make it
  admin (see above). Admins' own links are never deleted — test with
  a non-admin account.
- **"Logged out (device removed)" in the logs:** the spare phone
  unlinked the bot. The session is wiped automatically — link again
  with a fresh QR/code (see above).
- **QR never appears:** the session may already be saved in Redis.
  If the bot is stuck, delete the Redis keys `antilink:auth:creds`
  and `antilink:auth:keys` and restart the service for a fresh QR.
- **Session lost after redeploy:** `REDIS_URL` is missing or wrong —
  without it the bot uses the local auth folder, which Render wipes.

## Project layout

```
src/
  index.js       entry point: health server + bot
  bot.js         Baileys wiring: connect, QR/pairing, delete + warn
  links.js       link detector + whitelist (pure, tested)
  decide.js      should-delete? + warning message builder (pure, tested)
  warned.js      warn-every-5-deletes counter, per sender per group (tested)
  message.js     pull text out of a WhatsApp message (pure, tested)
  config.js      env parsing (pure, tested)
  auth-redis.js  Baileys auth state backed by Redis (tested with a fake)
  health.js      GET /health server
tests/           node:test suites — run with: npm test
render.yaml      Render Blueprint (web service only; also in deploy/)
```

## Tests

```sh
npm install
npm test          # 57 tests: link detector, whitelist, decision logic,
                  # warning messages, warn-every-5 counter, message-text
                  # extraction, config, Redis auth-state round-trips
```

## Security notes

- `.env` and `auth/` are gitignored. **Never commit the WhatsApp
  session** — anyone with it can act as the bot's number.
- The Redis auth keys (`antilink:auth:*`) are session credentials.
  Do not share them or paste them in chat.
- If the spare number is ever banned or the session leaks, unlink
  the device from the phone (Linked devices) and delete the
  `antilink:auth:*` keys from Redis.
