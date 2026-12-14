# Troubleshooting

Find your symptom below. In most cases the console (the bot's text output) tells you what is wrong.

## The bot won't start
| What you see | Cause | Fix |
|---|---|---|
| `Cannot find module ...` | Packages not installed | Run `npm install` in the bot's folder |
| `ERR_MODULE_NOT_FOUND` for a file such as `features.js` | A file is missing | Upload all the `.js` files from the repository |
| `SyntaxError`, `Unexpected token`, or `fetch is not defined` | Node.js is too old | Use Node.js 18 or newer (`node -v` shows your version) |
| `Cannot read properties of undefined` right at startup, or the channel is not found | `.env` is missing or wrong | See "My settings aren't loading" below |
| `ENOENT ... tokens.json` | You haven't logged in yet | Run `npm run auth` |
| `npm install` fails or is killed | Not enough disk space or memory on the host | Delete `node_modules` and try again, or use a larger plan |
| `EBADENGINE` warnings | A package prefers a different Node version | Usually harmless, but updating Node removes them |

## My settings aren't loading
- The file must be named exactly `.env` (not `.env.txt`, not `env`) and sit in the same folder as `bot.js`.
- Names must be exactly `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` and `CHANNEL`, with no spaces around `=` and nothing after the value.
- `CHANNEL` is your Twitch username in lowercase, without `#` or `@`.
- On a hosting panel you can set the same names in the **Startup** or **Variables** tab instead. Those take priority over the file.

## Login problems (`npm run auth`)
- **The page fails to load after you approve.** That is normal. Copy the **entire** address from the browser bar, it contains `code=`, and paste it into the terminal.
- **`Auth failed` or `invalid_grant`.** Codes work once and expire quickly. Run `npm run auth` again and paste the fresh address straight away.
- **`redirect_mismatch`.** In your Twitch app settings, the OAuth Redirect URL must be exactly `http://localhost:3000` (http, no slash at the end), and saved.
- **`invalid client`.** The client ID or secret is wrong. If you created a new secret, update `.env`; the old one stops working.
- **Log in with the account the bot should chat as.** The bot posts as that account.
- After an update that adds features, run `npm run auth` again so Twitch grants the new permissions.

## The bot is online but doesn't answer
1. Type `!commands` in your chat. If nothing happens, check that `CHANNEL` matches your channel and that the console shows `Bot connected to #yourchannel`.
2. Commands run only from the main chat, not from a viewer's DMs.
3. Many commands have cooldowns, so wait a few seconds and try again.
4. Mod-only commands (such as `!addcom`) work for the broadcaster and moderators only.

## A feature says it is unavailable
- `!followage`, `!announce`, or ranks that don't count watch time usually mean a missing permission. Run `npm run auth` again.
- `!game`, `!title`, `!viewers`, `!uptime` say the stream is offline when you are not live. That is expected.
- Points, ranks and watch time are only counted while you are live.

## The dashboard won't open
- The console should say `Dashboard running on port NNNN`. If it says `Dashboard is off`, add `DASHBOARD_PASSWORD=...` to your `.env` and restart.
- Use `http://` (not `https://`) with the right port from the console.
- After 5 wrong passwords an address is locked out for 5 minutes.
- Your host may block the port. Panels usually show the address and port under a Network or Connection tab.
- Changes you make in the dashboard are saved right away; refresh the page if it looks out of date.

## The AI doesn't reply
- `!ask` needs a question after it, for example `!ask what is the discord?`.
- Replies are rate limited: one per person per minute, one every 15 seconds overall, and a hard cap per 10 minutes. Wait and try again.
- Type `!ai` to see whether it is on, and `!chatty` to see chatty mode. Turn them on with `!ai on` and `!chatty on`.
- Chatty mode only speaks when it already knows a confident answer. A new bot knows almost nothing, so answer your viewers in chat and it learns.
- If you connected an outside AI service and see `AI reply failed: ... 404` or `model_not_found`, the model name or key is wrong for that service.

## The bot isn't saving what it learns
- The console prints lines starting with 🧠 that show where `brain.json` is saved. Check that the file exists there.
- `Brain could not save` means the folder is read-only or full. Fix the permissions or free some space.
- If the files vanish after every restart, your host erases files. See the hosting notes in [HOSTING.md](HOSTING.md).
- A viewer-taught answer is only used after two different viewers gave it. Answers from the streamer and mods are used immediately.

## A wrong or silly AI reply
- A mod can type `!bad` right after it, and the bot forgets that answer.
- See and delete learned answers in the dashboard's **Brain** tab, or with `!unlearn`.
- Turn the learning off with `!brain off`, or the unprompted replies with `!chatty off`.

## Messages show under my own name
The bot posts as the account you logged in with during `npm run auth`. AI replies start with 🤖 so viewers can tell them apart.
To use a separate bot account, log in with that account during `npm run auth` and make it a moderator of your channel.
This setup has not been tested, so expect some commands to need adjusting.

## Something is wrong and I can't tell what
1. Restart the bot and read the first lines of the console.
2. Run `npm run check`. It reports any file with a code error.
3. Ask for help. Include: what you did, what you expected, the exact error text, your Node version (`node -v`), and where you host it.
   **Never post your `.env`, client secret, tokens or passwords.** If you did, create new ones.

## Get help
Join the Discord server: <https://discord.gg/ybmQtdPsYT>
