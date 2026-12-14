import { db, touch, rankName } from './features.js';

// ---------- Settings (edit these) ----------
const WELCOME_FIRST_TIMERS = true; // greet viewers the first time they ever chat
const TRIVIA_POINTS = 50;
const TRIVIA_SECONDS = 45;
const RPS_WIN_POINTS = 5;
const COMMAND_COOLDOWN_MS = 5_000; // per command, for everyone
const RPS_COOLDOWN_MS = 30_000; // per viewer
const WELCOME_BACK_HOURS = 12; // greet returning viewers after this long away
const HYPE_MSGS_PER_MIN = 25; // chat speed that counts as "on fire"
const HYPE_COOLDOWN_MS = 10 * 60_000;
const QUIET_MINUTES = 10; // post an icebreaker if chat is silent this long while you are live
const ICEBREAKER_COOLDOWN_MS = 20 * 60_000;
// -------------------------------------------

const EIGHT_BALL = [
  'It is certain.', 'Without a doubt.', 'Yes, definitely.', 'You can count on it.', 'Most likely.',
  'Outlook good.', 'Signs point to yes.', 'Reply hazy, try again.', 'Ask again later.', 'Better not tell you now.',
  'Cannot predict now.', "Don't count on it.", 'My reply is no.', 'Very doubtful.', 'Outlook not so good.',
];
const JOKES = [
  "Why don't skeletons fight each other? They don't have the guts.",
  'Why did the gamer bring a ladder? To reach the next level.',
  "What's a pirate's favorite letter? You'd think R, but his first love is the C.",
  'Why do pirates take so long to learn the alphabet? They spend years at C.',
  'What do you call a sleeping bull? A bulldozer.',
  "Why can't you trust stairs? They're always up to something.",
  'Why did the scarecrow win an award? He was outstanding in his field.',
  'What do you call fake spaghetti? An impasta.',
  'I only know 25 letters of the alphabet. I don\u2019t know y.',
  'Why did the computer go to the doctor? It had a virus.',
];
const FACTS = [
  'Honey never spoils. Archaeologists have found edible honey in ancient Egyptian tombs.',
  'Octopuses have three hearts.',
  'Bananas are berries, but strawberries are not.',
  'A day on Venus is longer than its year.',
  "Sea otters hold hands while they sleep so they don't drift apart.",
  'Wombats produce cube-shaped droppings.',
  'Sharks have been around longer than trees.',
  'Lightning can be about five times hotter than the surface of the sun.',
];
const TRIVIA = [
  { q: 'What company created Fortnite?', a: ['epic games', 'epic'] },
  { q: 'What is the in-game currency in Fortnite called?', a: ['vbucks', 'v bucks'] },
  { q: 'What is the largest planet in our solar system?', a: ['jupiter'] },
  { q: 'How many sides does a hexagon have?', a: ['6', 'six'] },
  { q: 'What is the capital of Japan?', a: ['tokyo'] },
  { q: 'Which company makes the Xbox?', a: ['microsoft'] },
  { q: 'What is 12 times 12?', a: ['144'] },
  { q: 'Which ocean is the largest?', a: ['pacific', 'pacific ocean'] },
  { q: 'What color do you get by mixing blue and yellow?', a: ['green'] },
  { q: 'How many continents are there?', a: ['7', 'seven'] },
  { q: 'What is the chemical symbol for gold?', a: ['au'] },
  { q: 'What gas do plants take in from the air?', a: ['carbon dioxide', 'co2'] },
];
const LURK = [
  'Thanks for lurking, {n}! Enjoy the stream 💜',
  "{n} is now lurking. We'll be here when you're back!",
  'Lurk mode on for {n}. Thanks for hanging out! 👀',
];
const HYPE = [
  '🔥 Chat is on fire right now! Love the energy, you are all awesome!',
  '⚡ Chat is moving fast! Thanks for the hype, everyone! 💜',
  '🚀 The chat is going wild! Keep it coming!',
];
const ICEBREAKERS = [
  'Chat check! What game should we play next?',
  "Quiet in here... what's everyone up to today?",
  "Question for chat: what's the best game you've played this year?",
  "Who's lurking? Say hi if you're here 👋",
  'Hot take time: what is an overrated game?',
  'What snack is everyone having during the stream? 🍕',
];
const UNLURK = ['Welcome back, {n}! 👋', '{n} has returned from the shadows! 🎉'];

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const fill = (s, n) => s.replace('{n}', n);

export function createExtras({ say, api, broadcasterId }) {
  db.extras ??= { enabled: true };
  db.seen ??= {};
  const on = () => db.extras.enabled !== false;
  let msgTimes = [];
  let lastChatAt = Date.now();
  let lastHype = 0;
  let lastIce = 0;
  const dur = (date) => {
    const m = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  };
  const cd = new Map();
  const cool = (key, ms, now) => {
    if (now - (cd.get(key) ?? 0) < ms) return false;
    cd.set(key, now);
    return true;
  };
  let trivia = null; // { q, answers, display, timer }
  let lastQ = -1;

  const streamInfo = async () => {
    try {
      return await api.streams.getStreamByUserId(broadcasterId); // null when offline
    } catch (e) {
      console.error('stream info failed:', e.message);
      return undefined;
    }
  };

  // Break the silence when chat has gone quiet while you are live
  setInterval(async () => {
    const now = Date.now();
    if (!on() || now - lastChatAt < QUIET_MINUTES * 60_000 || now - lastIce < ICEBREAKER_COOLDOWN_MS) return;
    if (await streamInfo()) {
      lastIce = now;
      say(pick(ICEBREAKERS));
    }
  }, 60_000).unref();

  function endTrivia(announce) {
    if (!trivia) return;
    clearTimeout(trivia.timer);
    if (announce) say(`⏰ Time's up! The answer was: ${trivia.display}`);
    trivia = null;
  }

  // Returns true if the message was one of our commands
  async function handle(msg, text) {
    const info = msg.userInfo;
    const user = info.userName;
    const name = info.displayName;
    const staff = info.isBroadcaster || info.isMod;
    const t = text.trim();
    const [first = '', ...args] = t.split(/\s+/);
    const cmd = first.toLowerCase();
    const now = Date.now();
    lastChatAt = now;

    if (!cmd.startsWith('!')) {
      // Trivia answers
      if (trivia && !info.isBroadcaster) {
        const n = norm(t);
        const hit = trivia.answers.some((a) => n === a || (a.length >= 4 && ` ${n} `.includes(` ${a} `)));
        if (hit) {
          const q = trivia;
          trivia = null;
          clearTimeout(q.timer);
          db.points[user] = (db.points[user] ?? 0) + TRIVIA_POINTS;
          touch();
          say(`🎉 ${name} got it! The answer: ${q.display}. +${TRIVIA_POINTS} points!`);
        }
      }
      // Welcome first-time chatters (features.js has just recorded their first message)
      if (WELCOME_FIRST_TIMERS && db.stats?.[user]?.messages === 1) {
        say(`Welcome to the stream, @${name}! 👋 Type !commands to see what I can do.`);
      }
      // Welcome back returning viewers, with their rank
      const prev = db.seen[user];
      db.seen[user] = now;
      touch();
      const s = db.stats?.[user];
      if (on() && prev && s && s.messages > 1 && now - prev > WELCOME_BACK_HOURS * 3_600_000) {
        const who = db.profiles?.[user]?.nick ?? `@${name}`;
        say(`Welcome back, ${who}! 👋 You're ${rankName(s.xp)} with ${s.xp} XP.`);
      }
      // Chat speed: celebrate when chat is on fire
      msgTimes = msgTimes.filter((x) => now - x < 600_000);
      msgTimes.push(now);
      if (on() && now - lastHype > HYPE_COOLDOWN_MS && msgTimes.filter((x) => now - x < 60_000).length >= HYPE_MSGS_PER_MIN) {
        lastHype = now;
        say(pick(HYPE));
      }
      return false;
    }

    switch (cmd) {
      case '!game':
      case '!title':
      case '!viewers': {
        if (!cool(cmd, COMMAND_COOLDOWN_MS, now)) return true;
        const s = await streamInfo();
        if (s === undefined) say('Stream info is unavailable right now.');
        else if (!s) say('The stream is offline right now.');
        else if (cmd === '!game') say(`Now playing: ${s.gameName || 'unknown'}`);
        else if (cmd === '!title') say(`Stream title: ${s.title || 'untitled'}`);
        else say(`${s.viewers} viewer${s.viewers === 1 ? '' : 's'} watching right now.`);
        return true;
      }
      case '!so':
      case '!shoutout': {
        if (!staff) return true;
        const target = (args[0] ?? '').replace(/^@/, '');
        if (!/^\w{3,25}$/.test(target)) return say('Usage: !so @username'), true;
        let game = '';
        try {
          const u = await api.users.getUserByName(target);
          if (u === null) return say(`I couldn't find a channel called ${target}.`), true;
          const c = u ? await api.channels.getChannelInfoById(u) : null;
          if (c?.gameName) game = ` They were last playing ${c.gameName}.`;
        } catch (err) {
          console.error('shoutout lookup failed:', err.message);
        }
        say(`📣 Go check out ${target} at twitch.tv/${target.toLowerCase()}!${game} Drop them a follow 💜`);
        return true;
      }
      case '!catchup': {
        if (!cool(cmd, COMMAND_COOLDOWN_MS, now)) return true;
        const s = await streamInfo();
        if (s === undefined) say('Stream info is unavailable right now.');
        else if (!s) say('The stream is offline right now.');
        else {
          const recent = msgTimes.filter((x) => now - x < 600_000).length;
          say(`📺 ${s.title || 'Untitled'} | ${s.gameName || 'unknown game'} | live for ${dur(s.startDate)} | ${s.viewers} watching | ${recent} chat messages in the last 10 min`);
        }
        return true;
      }
      case '!extras': {
        if (!staff) return true;
        const sub = (args[0] ?? '').toLowerCase();
        if (sub === 'on' || sub === 'off') {
          db.extras.enabled = sub === 'on';
          touch();
          say(`Auto features (welcome back, hype, icebreakers) are ${sub}.`);
        } else say(`Auto features are ${on() ? 'on' : 'off'}. Use !extras on or !extras off.`);
        return true;
      }
      case '!lurk':
        say(fill(pick(LURK), name));
        return true;
      case '!unlurk':
        say(fill(pick(UNLURK), name));
        return true;
      case '!8ball':
        if (!cool(cmd, COMMAND_COOLDOWN_MS, now)) return true;
        say(args.length ? `🎱 ${pick(EIGHT_BALL)}` : 'Ask a question first, like: !8ball will I win?');
        return true;
      case '!joke':
        if (cool(cmd, COMMAND_COOLDOWN_MS, now)) say(pick(JOKES));
        return true;
      case '!fact':
        if (cool(cmd, COMMAND_COOLDOWN_MS, now)) say(`💡 ${pick(FACTS)}`);
        return true;
      case '!dice':
      case '!roll': {
        if (!cool(cmd, COMMAND_COOLDOWN_MS, now)) return true;
        const sides = Math.min(1000, Math.max(2, parseInt(args[0], 10) || 6));
        say(`🎲 ${name} rolled a ${1 + Math.floor(Math.random() * sides)} (d${sides})`);
        return true;
      }
      case '!coinflip':
      case '!flip':
        if (cool(cmd, COMMAND_COOLDOWN_MS, now)) say(`🪙 ${name} flipped ${Math.random() < 0.5 ? 'heads' : 'tails'}!`);
        return true;
      case '!rps': {
        const map = { r: 'rock', rock: 'rock', p: 'paper', paper: 'paper', s: 'scissors', scissors: 'scissors' };
        const you = map[(args[0] ?? '').toLowerCase()];
        if (!you) return say('Usage: !rps rock, paper or scissors'), true;
        if (!cool('rps:' + user, RPS_COOLDOWN_MS, now)) return true;
        const bot = pick(['rock', 'paper', 'scissors']);
        const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
        let result = "It's a tie!";
        if (beats[you] === bot) {
          result = `${name} wins! +${RPS_WIN_POINTS} points 🎉`;
          db.points[user] = (db.points[user] ?? 0) + RPS_WIN_POINTS;
          touch();
        } else if (beats[bot] === you) result = 'I win! 🤖';
        say(`${name} chose ${you}, I chose ${bot}. ${result}`);
        return true;
      }
      case '!trivia': {
        if (!staff) return true;
        if ((args[0] ?? '').toLowerCase() === 'stop') {
          if (trivia) endTrivia(false), say('Trivia stopped.');
          return true;
        }
        if (trivia) return say('A trivia question is already running!'), true;
        let i;
        do i = Math.floor(Math.random() * TRIVIA.length);
        while (i === lastQ && TRIVIA.length > 1);
        lastQ = i;
        const q = TRIVIA[i];
        trivia = { answers: q.a.map(norm), display: q.a[0], timer: setTimeout(() => endTrivia(true), TRIVIA_SECONDS * 1000) };
        say(`🧠 TRIVIA: ${q.q} Type your answer in chat! (${TRIVIA_SECONDS}s, ${TRIVIA_POINTS} points)`);
        return true;
      }
      default:
        return false;
    }
  }

  return { handle };
}
