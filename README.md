# Twitch Chat Bot

A self-learning chat bot for Twitch, written in Node.js. It thanks subs and gifts, reads Bits and Hype Chats,
moderates spam, runs points, ranks, giveaways, games and trivia, answers questions on its own, and learns from the way
you answer your viewers. It has a password-protected web dashboard, and **needs no AI API key and no model download**.

Everything works through chat, so it suits streamers on a console (Xbox, PlayStation, Switch) where overlays aren't possible.
It runs from your own channel account.

## Features

**Stream events**
- Thank-yous for subs, resubs, gifted subs and mass gifts
- Replies to Bits cheers and Hype Chats
- Raid greetings

**Moderation**
- Removes links from non-subscribers, all-caps messages and repeated spam (timeout for repeat offenders)

**Community**
- Custom commands you add and edit from chat, and timed messages
- Points earned by chatting, viewer ranks with XP and watch time, leaderboards
- Giveaways, quotes, betting, duels, roulette, rock-paper-scissors, trivia with point rewards
- `!8ball`, `!joke`, `!fact`, `!dice`, `!coinflip`, `!lurk`, `!so` shoutouts, `!announce`, `!catchup`
- Live info: `!game`, `!title`, `!viewers`, `!uptime`, `!followage`
- Editable social links (`!socials`, `!discord`, `!twitter`...) changed from the dashboard, no code edits
- Welcomes first-time and returning viewers, celebrates fast chat, breaks the silence when chat goes quiet

**AI that learns (no API key)**
- Built-in and taught answers for common questions (`!teach words | answer`)
- A brain that learns when you or your mods answer a viewer, and from viewers who agree with each other
  (a viewer-taught answer is only used after two different viewers gave it)
- Chatty mode: replies on its own without `!`, with cooldowns. Every AI reply starts with 🤖
- Remembers what viewers say about themselves ("call me ...", "my favorite game is ..."), with `!forgetme`
- Optional: connect an outside AI service with `AI_API_KEY` in your `.env`

**Dashboard**
- Tabs: Quick, Commands, Timers, Quotes, AI, Fun, Brain, Socials, Viewers

## Requirements
- Node.js 18 or newer
- A Twitch account and a Twitch developer application
- Somewhere to keep it running (a PC, a VPS, or a hosting panel that runs `npm install` and starts a file)

## Quick start
1. **Create a Twitch app** at <https://dev.twitch.tv/console>. Set the OAuth redirect URL to `http://localhost:3000`,
   the client type to **Confidential**, and the category to **Chat Bot**.
2. **Get the code** and install:
   ```bash
   git clone https://github.com/erfandhrubo/twitch-chat-bot.git
   cd twitch-chat-bot
   npm install
   ```
3. **Create your `.env`** by copying `.env.example` and filling in your values:
   ```
   TWITCH_CLIENT_ID=your_client_id
   TWITCH_CLIENT_SECRET=your_client_secret
   CHANNEL=your_channel_name
   ```
   `CHANNEL` is your Twitch username in lowercase, with no `#`. Hosting panels can set the same variables instead of a file.
4. **Log in once:**
   ```bash
   npm run auth
   ```
   Open the link it prints, approve, then copy the full address from your browser's address bar (the page will fail to
   load, that is normal) and paste it into the terminal. This creates `tokens.json`. Run it again whenever an update asks
   for new permissions.
5. **Start the bot:**
   ```bash
   npm start
   ```
   You should see `Bot connected to #your_channel_name`.

## Configuration
| Setting | Where |
|---|---|
| Twitch ID, secret, channel | `.env` (`TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `CHANNEL`) |
| Dashboard password (turns the dashboard on) | `.env` (`DASHBOARD_PASSWORD`) |
| Outside AI service (optional) | `.env` (`AI_API_KEY`, `AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL`) |
| Social links and nicknames | Dashboard, **Socials** tab, or `!setsocial` in chat |
| Point rewards, rank levels, game odds, cooldowns | Settings at the top of `features.js`, `extras.js`, `brain.js`, `ai.js` |
| Quick answers, mention words | `FAQ` and `MENTION_WORDS` at the top of `ai.js` |

## Commands
Viewers: `!commands` `!rank` `!ranks` `!toprank` `!points` `!leaderboard` `!give` `!watchtime` `!stats` `!followage` `!uptime`
`!game` `!title` `!viewers` `!catchup` `!quote` `!enter` `!roulette` `!duel` `!accept` `!bet` `!rps` `!8ball` `!joke` `!fact`
`!dice` `!coinflip` `!lurk` `!unlurk` `!ask` `!trending` `!me` `!forgetme` `!socials` `!discord` `!twitter` `!instagram`
`!youtube` `!tiktok`

Streamer and mods (`!modcommands` lists them in chat): `!addcom` `!editcom` `!delcom` · `!addtimer` `!deltimer` `!timers` ·
`!giveaway start|draw|count|end` · `!bet open|win|cancel` · `!addquote` `!delquote` · `!addpoints` `!addxp` ·
`!announce [color] text` · `!trivia` · `!so @user` · `!teach words | answer` `!unteach` `!faqlist` ·
`!learn question | answer` `!unlearn id` `!bad` `!good` `!brain on|off` · `!ai on|off` · `!chatty on|off` ·
`!extras on|off` · `!setsocial name value`

## Twitch permissions requested
`chat:read`, `chat:edit`, `moderator:manage:chat_messages`, `moderator:manage:banned_users`, `moderator:read:followers`,
`moderator:manage:announcements`, `moderator:read:chatters`. Without `moderator:read:chatters` the bot still works, but only
tracks viewers who chat.

## Project layout
| File | Purpose |
|---|---|
| `bot.js` | Starts everything: chat connection, subs, gifts, raids, Bits, Hype Chat, moderation |
| `auth.js` | One-time Twitch login that works from a phone |
| `env.js` | Loads `.env` on any Node version |
| `features.js` | Commands, timers, points, ranks, giveaways, quotes, betting, games, social links |
| `extras.js` | Live info, welcomes, trivia, fun commands, hype detector, icebreakers |
| `ai.js` | Chat helper: mentions, `!ask`, automatic answers, chatty mode, taught answers |
| `brain.js` | Self-learning memory, viewer profiles, trending words |
| `dashboard.js` | The web dashboard |

The bot saves its data next to the code: `data.json` (points, ranks, commands, quotes, links) and `brain.json` (learned
answers). Keep both when you update the files. Both, plus `tokens.json` and `.env`, are in `.gitignore`.

## Security
- **Never commit** `.env`, `tokens.json`, `data.json` or `brain.json`. If a secret or key ever leaked, create a new one.
- The dashboard serves plain HTTP. Use a long, unique password, share the address with nobody, and put it behind HTTPS
  (a reverse proxy) if you can. It locks out an address for 5 minutes after 5 wrong passwords.
- The bot posts as your own account. Every AI reply starts with 🤖 so viewers know it is automated.
- Only streamer and mod replies are learned immediately. Links, personal data and offensive words are never learned.

## Disclaimer
This project is not affiliated with or endorsed by Twitch. You are responsible for following the Twitch Terms of Service
and Developer Agreement, and any rules of the places you host it.

## Help and support
- **Hosting guide:** [HOSTING.md](HOSTING.md) covers your own computer, a VPS, hosting panels, the dashboard, updating and backups.
- **Problems:** [TROUBLESHOOTING.md](TROUBLESHOOTING.md) lists common errors and how to fix them.
- **Questions or ideas:** join the Discord server: <https://discord.gg/ybmQtdPsYT>
- **Bugs:** open an issue on GitHub and include your Node version and the exact console error. Never include secrets.

## License
MIT, see [LICENSE](LICENSE).
