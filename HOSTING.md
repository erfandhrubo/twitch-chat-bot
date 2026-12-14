# Hosting the bot

The bot must stay running to answer chat. This guide covers the common ways to host it, including from a phone.

## What you need
- **Node.js 18 or newer** on the machine that runs the bot.
- A Twitch developer app (see the README, Quick start, step 1).
- Write access to the bot's folder. It saves `data.json`, `brain.json` and `tokens.json` there.
- Internet access (the bot connects out to Twitch; nothing has to connect in, except the optional dashboard).

## Option 1: Your own computer or a Raspberry Pi
1. Install Node.js (the LTS version) from <https://nodejs.org>.
2. Download this repository (green **Code** button, then **Download ZIP**) and unzip it.
3. Open a terminal in the folder and run `npm install`.
4. Create a `.env` file next to `bot.js` (copy `.env.example`) and fill in your values.
5. Run `npm run auth` once to log in, then `npm start`.

The bot only runs while the program is open. To keep it running in the background and restart it after a reboot, use PM2 (see Option 2, step 6).

## Option 2: A VPS (Ubuntu or Debian)
1. Connect with SSH. From a phone, an app such as Termius works.
2. Install the tools:
   ```bash
   sudo apt update && sudo apt install -y git curl
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt install -y nodejs
   ```
3. Get the code and install it:
   ```bash
   git clone https://github.com/erfandhrubo/twitch-chat-bot.git
   cd twitch-chat-bot
   npm install
   ```
4. Create your settings file: `nano .env`, paste your three values, then save (Ctrl+X, Y, Enter).
5. Log in once: `npm run auth`. Open the link in any browser (your phone is fine), approve, copy the **full address** from the
   address bar (the page fails to load, that is normal) and paste it into the terminal.
6. Keep it running with PM2:
   ```bash
   sudo npm install -g pm2
   pm2 start "npm start" --name twitch-bot
   pm2 save
   pm2 startup        # run the command it prints, so the bot restarts after a reboot
   ```
   Useful commands: `pm2 logs twitch-bot` (see the console), `pm2 restart twitch-bot`, `pm2 stop twitch-bot`.

## Option 3: A bot-hosting panel (Pterodactyl-style hosts and similar)
Many free and cheap hosts give you a web panel with a file manager and a console instead of a terminal.
1. Create a **Node.js** server. Make sure the Node version is 18 or newer.
2. In the file manager, upload all the `.js` files and `package.json`.
3. Add your settings. Either create a `.env` file (some phone browsers hide files that start with a dot, so upload `env.txt` and
   rename it to `.env`), or add the same names and values in the panel's **Startup** or **Variables** tab. Panel values take priority.
4. Set the startup file (often called "JS file" or "Main file") to `bot.js`. Most panels run `npm install` for you on start.
5. **First login.** If the panel has a terminal, run `npm run auth`. If it only has a console, set the startup file to `auth.js`,
   start the server, open the link it prints, approve, and paste the full address from the browser bar into the console's input
   box. When it says `Saved tokens.json`, set the startup file back to `bot.js` and start again.
6. Start the server. The console should say `Bot connected to #yourchannel`.

Free plans can limit disk space, memory, uptime, or erase files when the server restarts. If `brain.json` or `data.json`
disappear after a restart, your host does not keep files. Pick a plan that does.

## Using the dashboard
1. Set `DASHBOARD_PASSWORD` in your `.env`. Without it the dashboard stays off.
2. Restart the bot. The console prints `Dashboard running on port NNNN`.
3. Open `http://YOUR-SERVER-ADDRESS:NNNN` in a browser. The port is the one in the console. Panels usually set it for you
   through `SERVER_PORT`; otherwise the bot uses `PORT`, then 3000.

The dashboard uses plain HTTP, so choose a unique password. For better protection put it behind HTTPS with a reverse proxy
(for example Caddy or Nginx). If the page does not load, your host may not open that port to the internet.

## Updating
1. Stop the bot.
2. Replace the `.js` files and `package.json` with the new versions. **Do not replace or delete** `.env`, `tokens.json`,
   `data.json` and `brain.json`; they hold your settings, login, points, ranks and everything the bot learned.
3. Run `npm install` (panels do it automatically), then start the bot.
4. If the release notes or the console say new permissions are needed, run `npm run auth` again.

## Backups
Copy `data.json`, `brain.json` and `tokens.json` somewhere safe from time to time. To reset the bot, stop it and delete
`data.json` and/or `brain.json`.

## Hosting from only a phone
Everything above can be done from a phone: a browser for GitHub and the Twitch developer console, an SSH app or your host's panel
for the server, and the pasted login address in step 5. Use the panel's file manager to upload files, or `git clone` on a VPS.

## Need help?
See [TROUBLESHOOTING.md](TROUBLESHOOTING.md), or join the Discord: <https://discord.gg/ybmQtdPsYT>
