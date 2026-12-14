import { readFileSync, writeFileSync, existsSync } from 'node:fs';

// ---------- Settings (edit these) ----------
const CURRENCY = 'points';
const EARN_AMOUNT = 5; // points a viewer earns...
const EARN_EVERY_MS = 60_000; // ...for chatting, at most once per minute
const ROULETTE_WIN_CHANCE = 0.45; // a win pays back double the bet
const DUEL_EXPIRE_MS = 60_000;
const TIMER_MIN_CHAT = 5; // timers only fire if this many chat messages came in since the last one
const CUSTOM_CMD_COOLDOWN_MS = 5_000;
const DATA_FILE = 'data.json';

// Your social links. Change them from the dashboard (Socials tab) or with !setsocial, no code edits needed.
const DEFAULT_SOCIALS = { twitter: '', instagram: '', youtube: '', tiktok: '', discord: '', nicknames: '' };

// !commands list shown to viewers (custom commands and !socials etc. are added automatically)
const PUBLIC_COMMANDS = [
  '!rank', '!ranks', '!toprank', '!watchtime', '!stats', '!points', '!leaderboard', '!give',
  '!roulette', '!duel', '!bet', '!enter', '!quote', '!followage', '!uptime', '!ask',
  '!game', '!title', '!viewers', '!lurk', '!8ball', '!joke', '!fact', '!dice', '!coinflip', '!rps', '!catchup', '!trending', '!me', '!socials', '!discord',
];
const COMMANDS_PAGE_URL = ''; // optional: paste your channel page link to show it after the list
const COMMANDS_COOLDOWN_MS = 30_000;

// Viewer ranks and tracking
const RANKS = [
  { name: 'Rookie', min: 0 },
  { name: 'Bronze', min: 100 },
  { name: 'Silver', min: 500 },
  { name: 'Gold', min: 1500 },
  { name: 'Platinum', min: 4000 },
  { name: 'Diamond', min: 8000 },
  { name: 'Champion', min: 15000 },
  { name: 'Legend', min: 30000 },
];
const WATCH_XP_PER_MIN = 1; // XP for every minute a viewer is in chat while you're live
const CHAT_XP = 2; // extra XP for chatting (at most once per minute)
const RANKUP_BONUS = 50; // bonus points per tier reached (Silver = 100, Gold = 150...)
const TRACK_ONLY_WHEN_LIVE = true; // set false to track even when offline (handy for testing)
const IGNORED_USERS = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'wizebot', 'fossabot', 'soundalerts'];
// -------------------------------------------

const db = { commands: {}, quotes: [], points: {}, timers: [], stats: {} };
if (existsSync(DATA_FILE)) {
  try {
    Object.assign(db, JSON.parse(readFileSync(DATA_FILE, 'utf8')));
  } catch (e) {
    console.error('Could not read data.json:', e.message);
  }
}

db.socials = { ...DEFAULT_SOCIALS, ...(db.socials ?? {}) };

let dirty = false;
const touch = () => (dirty = true);
const flush = () => {
  if (!dirty) return;
  dirty = false;
  writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
};
setInterval(flush, 10_000).unref();
process.on('exit', flush);
process.on('SIGINT', () => process.exit());
process.on('SIGTERM', () => process.exit());

export { db, touch };

const clean = (s = '') => s.replace(/^@/, '').toLowerCase();
const bal = (u) => db.points[u] ?? 0;
const add = (u, n) => {
  db.points[u] = Math.max(0, bal(u) + n);
  touch();
};
const amountOf = (arg, u) =>
  (arg ?? '').toLowerCase() === 'all' ? bal(u) : /^\d+$/.test(arg ?? '') ? parseInt(arg, 10) : NaN;
const fmt = (n) => `${n} ${CURRENCY}`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ----- Social links -----
const SOCIAL_RULES = {
  twitter: /^@?\w{1,30}$/,
  instagram: /^@?[\w.]{1,40}$/,
  tiktok: /^@?[\w.]{1,40}$/,
  youtube: /^(@?[\w.-]{1,50}|(https?:\/\/)?(www\.)?youtube\.com\/[\w@\/.?=&%-]{1,100})$/i,
  discord: /^(https?:\/\/)?(discord\.gg|discord\.com\/invite)\/[\w-]{2,40}$/i,
};
export const SOCIAL_KEYS = [...Object.keys(SOCIAL_RULES), 'nicknames'];

// Checks and cleans one value. Returns { ok: true, value } or { ok: false, error }
export function normalizeSocial(key, value) {
  value = String(value ?? '').trim();
  if (key === 'nicknames') {
    const list = value.split(',').map((s) => s.trim()).filter(Boolean);
    if (value.length > 120 || list.some((w) => !/^[\w' -]{3,30}$/.test(w))) return { ok: false, error: 'Nicknames: use 3 to 30 letters each, separated by commas.' };
    return { ok: true, value: list.join(', ') };
  }
  if (!SOCIAL_RULES[key]) return { ok: false, error: 'Unknown social option.' };
  if (value && !SOCIAL_RULES[key].test(value)) return { ok: false, error: `That ${key} value does not look right.` };
  if ((key === 'discord' || (key === 'youtube' && /youtube\.com/i.test(value))) && value && !/^https?:\/\//i.test(value)) value = 'https://' + value;
  return { ok: true, value: value.replace(/^@/, '') };
}
export function setSocial(key, value) {
  const r = normalizeSocial(key, value);
  if (r.ok) {
    db.socials[key] = r.value;
    touch();
  }
  return r;
}
// The line !socials posts, e.g. "Twitter/X: @name | Instagram: name"
export function socialsLine() {
  const s = db.socials;
  const parts = [];
  if (s.twitter) parts.push(`Twitter/X: @${s.twitter}`);
  if (s.instagram) parts.push(`Instagram: ${s.instagram}`);
  if (s.youtube) parts.push(`YouTube: ${/^https?:/i.test(s.youtube) ? s.youtube : '@' + s.youtube}`);
  if (s.tiktok) parts.push(`TikTok: @${s.tiktok}`);
  if (s.discord) parts.push(`Discord: ${s.discord}`);
  return parts.join(' | ');
}

const tierIdx = (xp) => RANKS.reduce((best, r, i) => (xp >= r.min ? i : best), 0);
const stat = (login, name) => {
  const s = (db.stats[login] ??= { xp: 0, minutes: 0, messages: 0, first: Date.now(), last: Date.now(), name: name ?? login });
  if (name) s.name = name;
  return s;
};
export const rankName = (xp) => RANKS[tierIdx(xp)].name;
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`);

function since(date) {
  const ms = Date.now() - new Date(date).getTime();
  const d = Math.floor(ms / 864e5);
  const h = Math.floor((ms % 864e5) / 36e5);
  const m = Math.floor((ms % 36e5) / 6e4);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

const RESERVED = new Set([
  '!addcom', '!editcom', '!delcom', '!addtimer', '!deltimer', '!timers',
  '!points', '!balance', '!give', '!addpoints', '!leaderboard',
  '!quote', '!addquote', '!delquote', '!giveaway', '!followage', '!uptime',
  '!roulette', '!duel', '!accept', '!bet', '!announce',
  '!rank', '!ranks', '!toprank', '!watchtime', '!stats', '!addxp',
  '!commands', '!cmds', '!help', '!modcommands', '!ask', '!ai',
  '!game', '!title', '!viewers', '!lurk', '!unlurk', '!8ball', '!joke', '!fact', '!dice', '!roll',
  '!coinflip', '!flip', '!rps', '!trivia', '!teach', '!unteach', '!faqlist',
  '!so', '!shoutout', '!catchup', '!extras',
  '!learn', '!unlearn', '!bad', '!good', '!brain', '!trending', '!me', '!forgetme', '!chatty',
  '!socials', '!discord', '!twitter', '!instagram', '!youtube', '!tiktok', '!setsocial',
]);

export function createFeatures({ say, api, broadcasterId, userId, channelName = '', builtinCommands = [] }) {
  let lastCommandsList = 0;
  // Splits long text into several chat messages (Twitch limit is 500 characters)
  function sayLong(text) {
    let line = '';
    for (const w of text.split(' ')) {
      if ((line + ' ' + w).length > 450) {
        say(line);
        line = w;
      } else line = line ? line + ' ' + w : w;
    }
    if (line) say(line);
  }
  const ignored = (login) => login === channelName.toLowerCase() || IGNORED_USERS.includes(login);
  let live = !TRACK_ONLY_WHEN_LIVE;
  let warned = false;
  const recent = new Map(); // login -> last chat time (fallback for "who is here")
  const lastXp = new Map();

  function gainXp(login, n) {
    const s = db.stats[login];
    if (!s) return;
    const before = tierIdx(s.xp);
    s.xp += n;
    touch();
    const after = tierIdx(s.xp);
    if (after > before) {
      const bonus = RANKUP_BONUS * after;
      add(login, bonus);
      say(`🏆 ${s.name ?? login} ranked up to ${RANKS[after].name}! Bonus: ${fmt(bonus)}`);
    }
  }

  // Runs every minute: adds watch time and XP for everyone in chat while you are live
  async function tick() {
    if (TRACK_ONLY_WHEN_LIVE) {
      try {
        live = !!(await api.streams.getStreamByUserId(broadcasterId));
      } catch (e) {
        live = false;
      }
    }
    if (!live) return;
    let present;
    try {
      const list = await api.asUser(userId, (ctx) => ctx.chat.getChattersPaginated(broadcasterId).getAll());
      present = list.map((c) => ({ login: c.userName, name: c.userDisplayName }));
    } catch (e) {
      if (!warned) {
        warned = true;
        console.error('Viewer list unavailable (run npm run auth for the new permission). Tracking active chatters instead.', e.message);
      }
      const cutoff = Date.now() - 5 * 60_000;
      present = [...recent].filter(([, t]) => t >= cutoff).map(([login]) => ({ login, name: db.stats[login]?.name }));
    }
    for (const p of present) {
      if (ignored(p.login)) continue;
      stat(p.login, p.name).minutes++;
      gainXp(p.login, WATCH_XP_PER_MIN);
    }
    touch();
  }
  setInterval(tick, 60_000).unref();
  setTimeout(tick, 5_000).unref();

  let chatSince = 0;
  let giveaway = null; // { keyword, entries: Map(login -> displayName) }
  let bet = null; // { options: [], wagers: Map(login -> {option, amount}) }
  const duels = new Map(); // target login -> { from, amount, expires }
  const lastEarn = new Map();
  const cmdCooldown = new Map();
  const socialCd = new Map();

  // Timed messages
  setInterval(() => {
    if (chatSince < TIMER_MIN_CHAT) return;
    const now = Date.now();
    const due = db.timers.find((t) => now - (t.last ?? 0) >= t.minutes * 60_000);
    if (!due) return;
    due.last = now;
    chatSince = 0;
    touch();
    say(due.text);
  }, 30_000).unref();

  // Returns true if the message was a command we handled
  async function handle(msg, text) {
    const info = msg.userInfo;
    const user = info.userName;
    const name = info.displayName;
    const staff = info.isBroadcaster || info.isMod;
    const [first = '', ...args] = text.trim().split(/\s+/);
    const cmd = first.toLowerCase();
    const now = Date.now();

    // Earn points for chatting
    chatSince++;
    if (!cmd.startsWith('!') && now - (lastEarn.get(user) ?? 0) >= EARN_EVERY_MS) {
      lastEarn.set(user, now);
      add(user, EARN_AMOUNT);
    }

    // Track the viewer (messages, activity, chat XP)
    if (!ignored(user)) {
      const s = stat(user, name);
      s.messages++;
      s.last = now;
      recent.set(user, now);
      if (live && now - (lastXp.get(user) ?? 0) >= 60_000) {
        lastXp.set(user, now);
        gainXp(user, CHAT_XP);
      }
    }

    // Giveaway entry (silent, to avoid chat spam)
    if (giveaway && cmd === giveaway.keyword) {
      giveaway.entries.set(user, name);
      return true;
    }

    switch (cmd) {
      // ----- Custom commands -----
      case '!addcom':
      case '!editcom': {
        if (!staff) return true;
        const n = (args[0] ?? '').toLowerCase();
        const body = args.slice(1).join(' ');
        if (!n.startsWith('!') || !body) return say(`Usage: ${cmd} !name reply text`), true;
        if (RESERVED.has(n)) return say(`${n} is built in and can't be changed.`), true;
        const exists = n in db.commands;
        if (cmd === '!addcom' && exists) return say(`${n} already exists. Use !editcom to change it.`), true;
        if (cmd === '!editcom' && !exists) return say(`${n} doesn't exist. Use !addcom to create it.`), true;
        db.commands[n] = body;
        touch();
        say(`${cmd === '!addcom' ? 'Added' : 'Updated'} ${n}`);
        return true;
      }
      case '!delcom': {
        if (!staff) return true;
        const n = (args[0] ?? '').toLowerCase();
        if (!(n in db.commands)) return say('Usage: !delcom !name (must be a custom command)'), true;
        delete db.commands[n];
        touch();
        say(`Deleted ${n}`);
        return true;
      }

      // ----- Timed messages -----
      case '!addtimer': {
        if (!staff) return true;
        const mins = parseInt(args[0], 10);
        const body = args.slice(1).join(' ');
        if (!(mins >= 1) || !body) return say('Usage: !addtimer <minutes> <message>'), true;
        db.timers.push({ minutes: mins, text: body, last: Date.now() });
        touch();
        say(`Timer #${db.timers.length} added (every ${mins} min).`);
        return true;
      }
      case '!deltimer': {
        if (!staff) return true;
        const i = parseInt(args[0], 10) - 1;
        if (!db.timers[i]) return say('Usage: !deltimer <number>. See !timers.'), true;
        db.timers.splice(i, 1);
        touch();
        say('Timer removed.');
        return true;
      }
      case '!timers': {
        if (!staff) return true;
        say(
          db.timers.length
            ? db.timers.map((t, i) => `#${i + 1} every ${t.minutes}m: ${t.text.slice(0, 40)}`).join(' | ')
            : 'No timers set.'
        );
        return true;
      }

      // ----- Points -----
      case '!points':
      case '!balance': {
        const t = clean(args[0]) || user;
        say(`${t === user ? name : t} has ${fmt(bal(t))}.`);
        return true;
      }
      case '!give': {
        const t = clean(args[0]);
        const n = amountOf(args[1], user);
        if (!t || t === user || !(n > 0)) return say('Usage: !give @user <amount>'), true;
        if (bal(user) < n) return say(`${name}, you only have ${fmt(bal(user))}.`), true;
        add(user, -n);
        add(t, n);
        say(`${name} gave ${fmt(n)} to ${t}.`);
        return true;
      }
      case '!addpoints': {
        if (!staff) return true;
        const t = clean(args[0]);
        const n = parseInt(args[1], 10);
        if (!t || !Number.isInteger(n)) return say('Usage: !addpoints @user <amount>'), true;
        add(t, n);
        say(`${t} now has ${fmt(bal(t))}.`);
        return true;
      }
      case '!leaderboard': {
        const top = Object.entries(db.points)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5);
        say(top.length ? 'Top: ' + top.map(([u, p], i) => `${i + 1}. ${u} (${p})`).join(' | ') : 'Nobody has points yet.');
        return true;
      }

      // ----- Quotes -----
      case '!quote': {
        if (!db.quotes.length) return say('No quotes yet.'), true;
        const i = /^\d+$/.test(args[0] ?? '') ? parseInt(args[0], 10) - 1 : Math.floor(Math.random() * db.quotes.length);
        say(db.quotes[i] ? `#${i + 1}: ${db.quotes[i]}` : `Quote not found (there are ${db.quotes.length}).`);
        return true;
      }
      case '!addquote': {
        if (!staff) return true;
        const body = args.join(' ');
        if (!body) return say('Usage: !addquote <text>'), true;
        db.quotes.push(body);
        touch();
        say(`Quote #${db.quotes.length} added.`);
        return true;
      }
      case '!delquote': {
        if (!staff) return true;
        const i = parseInt(args[0], 10) - 1;
        if (!db.quotes[i]) return say('Usage: !delquote <number>'), true;
        db.quotes.splice(i, 1);
        touch();
        say('Quote removed.');
        return true;
      }

      // ----- Giveaway -----
      case '!giveaway': {
        if (!staff) return true;
        const sub = (args[0] ?? '').toLowerCase();
        if (sub === 'start') {
          const kw = (args[1] ?? '!enter').toLowerCase();
          giveaway = { keyword: kw, entries: new Map() };
          say(`🎁 Giveaway started! Type ${kw} to enter.`);
        } else if (!giveaway) {
          say('No giveaway running. Start one with: !giveaway start [keyword]');
        } else if (sub === 'draw') {
          const logins = [...giveaway.entries.keys()];
          if (!logins.length) return say('Nobody has entered yet!'), true;
          const w = pick(logins);
          say(`🎉 The winner is @${giveaway.entries.get(w)}! Congrats!`);
          giveaway.entries.delete(w);
        } else if (sub === 'count') {
          say(`${giveaway.entries.size} entries so far.`);
        } else if (sub === 'end') {
          giveaway = null;
          say('Giveaway ended.');
        } else {
          say('Usage: !giveaway start [keyword] | draw | count | end');
        }
        return true;
      }

      // ----- Twitch data -----
      case '!followage': {
        if (info.isBroadcaster) return say(`${name}, you're the broadcaster!`), true;
        try {
          const f = await api.asUser(userId, async (ctx) => {
            const ch = ctx.channels;
            if (ch.getChannelFollowers) {
              const r = await ch.getChannelFollowers(broadcasterId, info.userId);
              return r.data?.[0] ?? null;
            }
            return ch.getChannelFollower(broadcasterId, info.userId);
          });
          say(f ? `${name} has followed for ${since(f.followDate)}.` : `${name} is not following yet.`);
        } catch (e) {
          console.error('followage failed:', e.message);
          say('Follow info is unavailable right now.');
        }
        return true;
      }
      case '!uptime': {
        try {
          const s = await api.streams.getStreamByUserId(broadcasterId);
          say(s ? `Live for ${since(s.startDate)}.` : 'The stream is offline.');
        } catch (e) {
          console.error('uptime failed:', e.message);
          say('Uptime is unavailable right now.');
        }
        return true;
      }

      // ----- Mini-games -----
      case '!roulette': {
        const n = amountOf(args[0], user);
        if (!(n > 0)) return say('Usage: !roulette <amount|all>'), true;
        if (bal(user) < n) return say(`${name}, you only have ${fmt(bal(user))}.`), true;
        if (Math.random() < ROULETTE_WIN_CHANCE) {
          add(user, n);
          say(`🎰 ${name} won ${fmt(n)}! Balance: ${fmt(bal(user))}`);
        } else {
          add(user, -n);
          say(`🎰 ${name} lost ${fmt(n)}. Balance: ${fmt(bal(user))}`);
        }
        return true;
      }
      case '!duel': {
        const t = clean(args[0]);
        const n = amountOf(args[1], user);
        if (!t || t === user || !(n > 0)) return say('Usage: !duel @user <amount>'), true;
        if (bal(user) < n) return say(`${name}, you only have ${fmt(bal(user))}.`), true;
        duels.set(t, { from: user, amount: n, expires: now + DUEL_EXPIRE_MS });
        say(`⚔️ @${t}, ${name} challenges you to a duel for ${fmt(n)}! Type !accept within 60 seconds.`);
        return true;
      }
      case '!accept': {
        const d = duels.get(user);
        if (!d || d.expires < now) return say(`${name}, you have no active duel challenge.`), true;
        duels.delete(user);
        if (bal(d.from) < d.amount || bal(user) < d.amount) return say('Duel cancelled: someone is short on points.'), true;
        const [w, l] = Math.random() < 0.5 ? [d.from, user] : [user, d.from];
        add(w, d.amount);
        add(l, -d.amount);
        say(`⚔️ ${w} wins the duel and takes ${fmt(d.amount)} from ${l}!`);
        return true;
      }

      // ----- Betting -----
      case '!bet': {
        const sub = (args[0] ?? '').toLowerCase();
        if (sub === 'open') {
          if (!staff) return true;
          const opts = args.slice(1).join(' ').split('/').map((s) => s.trim()).filter(Boolean);
          if (opts.length < 2) return say('Usage: !bet open Option A / Option B'), true;
          bet = { options: opts, wagers: new Map() };
          say(`💰 Betting is open! ${opts.map((o, i) => `${i + 1}) ${o}`).join('  ')} | Type !bet <option#> <amount>`);
          return true;
        }
        if (sub === 'win' || sub === 'cancel') {
          if (!staff) return true;
          if (!bet) return say('No bet is open.'), true;
          if (sub === 'cancel') {
            for (const [u, w] of bet.wagers) add(u, w.amount);
            bet = null;
            return say('Bet cancelled. Everyone was refunded.'), true;
          }
          const idx = parseInt(args[1], 10) - 1;
          if (!bet.options[idx]) return say('Usage: !bet win <option#>'), true;
          const total = [...bet.wagers.values()].reduce((s, w) => s + w.amount, 0);
          const winners = [...bet.wagers].filter(([, w]) => w.option === idx);
          const pool = winners.reduce((s, [, w]) => s + w.amount, 0);
          if (!pool) {
            for (const [u, w] of bet.wagers) add(u, w.amount);
            say(`"${bet.options[idx]}" won, but nobody bet on it. Everyone was refunded.`);
          } else {
            for (const [u, w] of winners) add(u, Math.floor((total * w.amount) / pool));
            say(`🏆 "${bet.options[idx]}" wins! ${winners.length} bettor(s) split ${fmt(total)}.`);
          }
          bet = null;
          return true;
        }
        // Place a bet: !bet <option#> <amount>
        if (!bet) return say('No bet is open right now.'), true;
        const idx = parseInt(args[0], 10) - 1;
        const n = amountOf(args[1], user);
        if (!bet.options[idx] || !(n > 0)) return say('Usage: !bet <option#> <amount>'), true;
        if (bet.wagers.has(user)) return say(`${name}, you already placed a bet.`), true;
        if (bal(user) < n) return say(`${name}, you only have ${fmt(bal(user))}.`), true;
        add(user, -n);
        bet.wagers.set(user, { option: idx, amount: n });
        say(`${name} bet ${fmt(n)} on "${bet.options[idx]}".`);
        return true;
      }

      // ----- Command lists -----
      case '!commands':
      case '!cmds':
      case '!help': {
        if (now - lastCommandsList < COMMANDS_COOLDOWN_MS) return true;
        lastCommandsList = now;
        const all = [...new Set([...PUBLIC_COMMANDS, ...builtinCommands, ...Object.keys(db.commands)])];
        sayLong('📋 Commands: ' + all.join(' ') + (COMMANDS_PAGE_URL ? ` | Full list: ${COMMANDS_PAGE_URL}` : ''));
        return true;
      }
      case '!modcommands': {
        if (!staff) return true;
        sayLong(
          'Mod commands: !addcom !editcom !delcom | !addtimer !deltimer !timers | !giveaway start/draw/count/end | !bet open/win/cancel | !addquote !delquote | !addpoints !addxp | !announce | !trivia (or !trivia stop) | !teach words | answer, !unteach, !faqlist | !so @user | !extras on/off | !learn q | a, !unlearn id, !bad / !good (right after a learned answer), !brain on/off, !chatty on/off, !setsocial twitter|instagram|youtube|tiktok|discord value'
        );
        return true;
      }

      // ----- Ranks and tracking -----
      case '!rank': {
        const t = clean(args[0]) || user;
        const s = db.stats[t];
        if (!s) return say(`${t === user ? name : t} has no rank yet. Chat and watch to earn XP!`), true;
        const i = tierIdx(s.xp);
        const next = RANKS[i + 1];
        const pos = Object.values(db.stats).filter((x) => x.xp > s.xp).length + 1;
        say(
          `${s.name ?? t} is ${RANKS[i].name} | ${s.xp} XP | #${pos} of ${Object.keys(db.stats).length}` +
            (next ? ` | ${next.min - s.xp} XP to ${next.name}` : ' | MAX RANK 👑')
        );
        return true;
      }
      case '!ranks': {
        say('Ranks: ' + RANKS.map((r) => `${r.name} (${r.min} XP)`).join(' > '));
        return true;
      }
      case '!toprank': {
        const top = Object.entries(db.stats)
          .sort((a, b) => b[1].xp - a[1].xp)
          .slice(0, 5);
        say(
          top.length
            ? 'Top ranks: ' + top.map(([u, s], i) => `${i + 1}. ${s.name ?? u} (${RANKS[tierIdx(s.xp)].name}, ${s.xp} XP)`).join(' | ')
            : 'No ranks yet.'
        );
        return true;
      }
      case '!watchtime': {
        const t = clean(args[0]) || user;
        const s = db.stats[t];
        say(s ? `${s.name ?? t} has watched for ${hm(s.minutes)}.` : `No watch time recorded for ${t} yet.`);
        return true;
      }
      case '!stats': {
        const t = clean(args[0]) || user;
        const s = db.stats[t];
        if (!s) return say(`No stats for ${t} yet.`), true;
        say(
          `${s.name ?? t}: ${RANKS[tierIdx(s.xp)].name} | ${s.xp} XP | ${hm(s.minutes)} watched | ${s.messages} messages | ${fmt(bal(t))} | first seen ${new Date(s.first).toISOString().slice(0, 10)}`
        );
        return true;
      }
      case '!addxp': {
        if (!staff) return true;
        const t = clean(args[0]);
        const n = parseInt(args[1], 10);
        if (!t || !Number.isInteger(n)) return say('Usage: !addxp @user <amount>'), true;
        const s = stat(t);
        if (n >= 0) gainXp(t, n);
        else {
          s.xp = Math.max(0, s.xp + n);
          touch();
        }
        say(`${s.name ?? t} now has ${s.xp} XP.`);
        return true;
      }

      // ----- Social links (set in the dashboard or with !setsocial) -----
      case '!socials':
      case '!discord':
      case '!twitter':
      case '!instagram':
      case '!youtube':
      case '!tiktok': {
        if (now - (socialCd.get(cmd) ?? 0) < 10_000) return true;
        socialCd.set(cmd, now);
        if (cmd === '!socials') {
          const line = socialsLine();
          say(line ? `Find the streamer: ${line}` : 'No social links have been set yet.');
        } else {
          const key = cmd.slice(1);
          const v = db.socials[key];
          const label = { discord: 'Join the Discord', twitter: 'Twitter/X', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok' }[key];
          const shown = key === 'discord' || /^https?:/i.test(v) ? v : key === 'instagram' ? v : '@' + v;
          say(v ? `${label}: ${shown}` : `No ${key} link has been set yet.`);
        }
        return true;
      }
      case '!setsocial': {
        if (!staff) return true;
        const key = (args[0] ?? '').toLowerCase();
        const r = key === 'nicknames' || SOCIAL_RULES[key] ? setSocial(key, args.slice(1).join(' ')) : { ok: false, error: 'Usage: !setsocial twitter|instagram|youtube|tiktok|discord|nicknames value (leave the value empty to clear)' };
        say(r.ok ? `Saved ${key}.` : r.error);
        return true;
      }

      // ----- Announcements -----
      case '!announce': {
        if (!staff) return true;
        const colors = ['blue', 'green', 'orange', 'purple', 'primary'];
        const color = colors.includes((args[0] ?? '').toLowerCase()) ? args.shift().toLowerCase() : 'primary';
        const body = args.join(' ');
        if (!body) return say('Usage: !announce [blue|green|orange|purple] <message>'), true;
        try {
          await api.asUser(userId, (ctx) => ctx.chat.sendAnnouncement(broadcasterId, { message: body, color }));
        } catch (e) {
          console.error('announce failed:', e.message);
          say('Could not send the announcement. Run npm run auth again to update permissions.');
        }
        return true;
      }

      // ----- Custom commands (lookup) -----
      default: {
        const body = db.commands[cmd];
        if (!body) return false;
        if (now - (cmdCooldown.get(cmd) ?? 0) < CUSTOM_CMD_COOLDOWN_MS) return true;
        cmdCooldown.set(cmd, now);
        say(body.replaceAll('{user}', name));
        return true;
      }
    }
  }

  return { handle, tick };
}
