import { readFileSync, writeFileSync, existsSync, renameSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { db, touch } from './features.js';

// ---------- Settings (edit these) ----------
const FILE = 'brain.json'; // everything the bot learns is saved here (a few MB at most)
const MAX_PAIRS = 2000; // oldest, least-used answers are dropped beyond this
const MIN_SCORE_ASKED = 0.5; // how similar a question must be when someone asks the bot directly
const MIN_SCORE_AUTO = 0.62; // stricter, for answers the bot gives on its own
const MIN_SCORE_CHATTY = 0.78; // strictest, for jumping into a conversation unprompted
const COMMUNITY_LEARNING = true; // also learn from how viewers answer each other
const COMMUNITY_WINDOW_MS = 20_000; // a viewer reply counts for a message sent in the last 20 seconds
const COMMUNITY_MIN_VOTES = 2; // a viewer-taught answer is used only after 2 different viewers gave it
const SAVE_DELAY_MS = 2_000; // learned data is saved this long after any change
const LEARN_WINDOW_MS = 60_000; // an answer from you counts for a question asked in the last minute
const TRENDING_MINUTES = 30;
// -------------------------------------------

const BAD = /\b(fuck\w*|shit\w*|bitch\w*|cunt|porn\w*|sex\w*|rape\w*|kill yourself|nigg\w*|fag\w*)\b/i;
const SKIP_USERS = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'wizebot', 'fossabot', 'soundalerts'];
const STOP = new Set(
  'a an the and or but if then so of to in on at for with from by is are was were be been am do does did have has had i you he she it we they me my your our their this that these those just really very please pls hey hi hello yo lol can could will would should there here'.split(' ')
);
const ALIAS = {
  time: 'when', times: 'when', schedule: 'when', day: 'when', days: 'when', hour: 'when', hours: 'when',
  live: 'stream', streams: 'stream', play: 'game', plays: 'game', games: 'game', played: 'game',
};
const TREND_SKIP = new Set(['what', 'when', 'where', 'who', 'why', 'how', 'stream', 'streamer', 'chat', 'game', 'games', 'like', 'know', 'get', 'got', 'one']);
const stem = (w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
const tokens = (s, keepStops = false) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/'/g, ''))
    .filter((w) => w.length > 1 && (keepStops || !STOP.has(w)))
    .map(stem)
    .map((w) => ALIAS[w] ?? w);
// Words used to match a message; short phrases made only of filler words ("hello") still count
const keyOf = (s) => {
  const k = tokens(s);
  return k.length || String(s).trim().split(/\s+/).length > 3 ? k : tokens(s, true);
};
const normText = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const PRIVATE = /\b\d{6,}\b|\S+@\S+\.\S+/;
const isQuestion = (t) => t.length >= 8 && (/\?\s*$/.test(t) || /^(what|where|when|how|who|why|is|are|do|does|can|could|will|any)\b/i.test(t));
const cleanAnswer = (a) =>
  String(a).replace(/https?:\/\/\S+|www\.\S+/gi, '').replace(/@\w+/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);

function vec(toks, idf) {
  const m = new Map();
  for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1);
  let n = 0;
  for (const [t, c] of m) {
    const w = c * idf(t);
    m.set(t, w);
    n += w * w;
  }
  return { m, n: Math.sqrt(n) };
}
function cos(a, b) {
  if (!a.n || !b.n) return 0;
  let d = 0;
  for (const [t, w] of a.m) {
    const x = b.m.get(t);
    if (x) d += w * x;
  }
  return d / (a.n * b.n);
}

export function createBrain({ say, channelName }) {
  const channel = channelName.toLowerCase();
  const path = resolve(FILE);
  let data = { enabled: true, nextId: 1, answered: 0, observed: 0, pairs: [] };
  if (existsSync(FILE)) {
    try {
      data = { ...data, ...JSON.parse(readFileSync(FILE, 'utf8')) };
      console.log(`🧠 Brain loaded: ${data.pairs.length} learned answers from ${path}`);
    } catch (e) {
      console.error(`🧠 Could not read ${path} (${e.message}). Keeping a copy as brain.json.broken and starting fresh.`);
      try {
        copyFileSync(FILE, FILE + '.broken');
      } catch {}
    }
  } else console.log(`🧠 Brain is new. It will save what it learns to ${path}`);
  data.pairs = data.pairs.map((p) => ({ by: 'streamer', votes: 3, an: normText(p.a), ...p })); // upgrade older saves
  db.profiles ??= {};

  // ----- Saving: a couple of seconds after any change, atomically, with clear errors -----
  let dirty = false;
  let saveTimer = null;
  let announcedSave = false;
  let idfCache = null;
  let idfVer = 0;
  const vcache = new WeakMap();
  const save = () => {
    if (!dirty) return;
    dirty = false;
    try {
      writeFileSync(FILE + '.tmp', JSON.stringify(data));
      renameSync(FILE + '.tmp', FILE);
      if (!announcedSave) {
        announcedSave = true;
        console.log(`🧠 Brain saved ${data.pairs.length} answers to ${path}`);
      }
    } catch (e) {
      dirty = true;
      console.error(`🧠 Brain could not save to ${path}: ${e.message}`);
    }
  };
  const mark = () => {
    dirty = true;
    idfCache = null;
    idfVer++;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_DELAY_MS);
    saveTimer.unref?.();
  };
  setInterval(save, 15_000).unref();
  process.on('exit', save);
  process.on('beforeExit', save);

  const eligible = (p) => p.by !== 'chat' || p.votes >= COMMUNITY_MIN_VOTES;
  const getIdf = () => {
    if (!idfCache) {
      const df = new Map();
      for (const p of data.pairs) for (const t of new Set(p.k)) df.set(t, (df.get(t) ?? 0) + 1);
      const N = data.pairs.length;
      idfCache = (t) => Math.log(1 + (N + 1) / ((df.get(t) ?? 0) + 1));
    }
    return idfCache;
  };
  const getVec = (p) => {
    let c = vcache.get(p);
    if (!c || c.ver !== idfVer) {
      c = { ver: idfVer, v: vec(p.k, getIdf()) };
      vcache.set(p, c);
    }
    return c.v;
  };

  function prune() {
    const now = Date.now();
    data.pairs = data.pairs.filter((p) => eligible(p) || now - p.t < 24 * 3_600_000); // unconfirmed ideas expire after a day
    if (data.pairs.length > MAX_PAIRS) {
      data.pairs.sort((a, b) => b.uses + b.votes - (a.uses + a.votes) || b.t - a.t);
      data.pairs = data.pairs.slice(0, Math.floor(MAX_PAIRS * 0.9));
    }
  }

  // by: 'streamer' | 'manual' (trusted, used right away) or 'chat' (needs votes from different viewers)
  function learn(q, a, by, who) {
    q = String(q).trim().slice(0, 200);
    a = String(a);
    if (/https?:\/\/|www\./i.test(a) || /https?:\/\/|www\./i.test(q) || PRIVATE.test(a) || PRIVATE.test(q)) return false; // no links or personal data
    a = cleanAnswer(a);
    const k = keyOf(q);
    const an = normText(a);
    if (!k.length || a.length < 2 || !an || BAD.test(q) || BAD.test(a)) return false;
    if (by === 'chat' && (a.length > 100 || isQuestion(a))) return false;
    const idf = getIdf();
    const qv = vec(k, idf);
    let same = null;
    let similar = null;
    for (const p of data.pairs) {
      if (cos(qv, getVec(p)) < 0.85) continue;
      if (p.an === an) {
        same = p;
        break;
      }
      if (p.by !== 'chat') similar ??= p;
    }
    const now = Date.now();
    if (same) {
      if (by === 'chat') {
        if (who && same.lastU !== who) {
          same.votes++;
          same.lastU = who;
          if (same.votes === COMMUNITY_MIN_VOTES) console.log(`🧠 Confirmed by viewers: "${same.q}" -> "${same.a}"`);
        }
      } else {
        same.by = by;
        same.votes = Math.max(same.votes, 3);
      }
      same.t = now;
    } else if (by !== 'chat' && similar) {
      Object.assign(similar, { q, a, an, k, t: now, by, votes: Math.max(similar.votes, 3) }); // newest trusted answer wins
      console.log(`🧠 Updated from ${by}: "${q}" -> "${a}"`);
    } else {
      data.pairs.push({ id: data.nextId++, q, a, an, k, uses: 0, t: now, by, votes: by === 'chat' ? 1 : 3, lastU: who });
      if (by !== 'chat') console.log(`🧠 Learned from ${by}: "${q}" -> "${a}"`);
      if (data.pairs.length > MAX_PAIRS) prune();
    }
    mark();
    return true;
  }

  function answer(question, auto = false, chatty = false) {
    if (!data.enabled) return null;
    const k = keyOf(question);
    const short = question.trim().split(/\s+/).length <= 3;
    if (!k.length || (auto && k.length < 2 && !short)) return null;
    const qv = vec(k, getIdf());
    let best = null;
    let bs = 0;
    for (const p of data.pairs) {
      if (!eligible(p)) continue;
      const s = cos(qv, getVec(p)) * (p.by === 'chat' ? 0.95 : 1);
      if (s > bs) [bs, best] = [s, p];
    }
    if (!best || bs < (chatty ? MIN_SCORE_CHATTY : auto ? MIN_SCORE_AUTO : MIN_SCORE_ASKED)) return null;
    return { id: best.id, answer: best.a, score: bs };
  }

  let lastAnswer = null;
  function markUsed(id) {
    const p = data.pairs.find((x) => x.id === id);
    if (!p) return;
    p.uses++;
    data.answered++;
    lastAnswer = { id, t: Date.now() };
    mark();
  }

  // ----- Watching chat: learn from you, learn from viewers, profiles, trending words -----
  let recent = []; // chat messages from the last 2 minutes
  let words = []; // { t, w } for trending
  let lastPrune = Date.now();
  const skip = (u) => u === channel || SKIP_USERS.includes(u);
  const isPrompt = (t) => isQuestion(t) || t.split(/\s+/).length <= 3;

  function observe(msg, text) {
    const info = msg.userInfo;
    const user = info.userName;
    const t = text.trim();
    if (t.startsWith('!') || t.startsWith('🤖') || t.length < 2 || SKIP_USERS.includes(user)) return;
    const now = Date.now();
    data.observed++;
    recent = recent.filter((r) => now - r.t < 120_000);
    if (now - lastPrune > 3_600_000) {
      lastPrune = now;
      prune();
      mark();
    }

    if (info.isBroadcaster || info.isMod) {
      // A trusted reply: pair it with the viewer message it answers
      const m = t.match(/^@(\w+)\s+([\s\S]+)$/);
      let target = null;
      let ans = t;
      if (m) {
        target = [...recent].reverse().find((r) => r.user === m[1].toLowerCase());
        ans = m[2];
      } else {
        target = [...recent].reverse().find((r) => isQuestion(r.text) && now - r.t < LEARN_WINDOW_MS);
      }
      if (target && learn(target.text, ans, 'streamer', user)) recent = recent.filter((r) => r !== target);
      return;
    }
    if (skip(user) || BAD.test(t)) return;

    // Community learning: a viewer replying to another viewer
    if (COMMUNITY_LEARNING) {
      const m = t.match(/^@(\w+)\s+([\s\S]+)$/);
      let target = null;
      let ans = t;
      if (m) {
        target = [...recent].reverse().find((r) => r.user === m[1].toLowerCase());
        ans = m[2];
      } else {
        target = [...recent].reverse().find((r) => r.user !== user && now - r.t < COMMUNITY_WINDOW_MS && isPrompt(r.text));
      }
      if (target && target.user !== user) learn(target.text, ans, 'chat', user);
    }
    recent.push({ user, text: t, t: now });

    // Trending words
    words = words.filter((x) => now - x.t < TRENDING_MINUTES * 60_000);
    for (const w of new Set(t.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/))) {
      if (w.length > 2 && !STOP.has(w) && !TREND_SKIP.has(w)) words.push({ t: now, w });
    }
    // Viewer profile: only what they say about themselves
    const nick = t.match(/\b(?:call me|my name is) ([a-z][a-z' -]{1,19})\b/i);
    const game = t.match(/\bmy fav(?:ou?rite)? game is ([a-z0-9][a-z0-9' :-]{1,29})/i);
    if (nick || game) {
      const p = (db.profiles[user] ??= {});
      if (nick && !BAD.test(nick[1])) p.nick = nick[1].trim();
      if (game && !BAD.test(game[1])) p.game = game[1].trim();
      touch();
    }
  }

  const stats = () => ({
    enabled: data.enabled,
    pairs: data.pairs.filter(eligible).length,
    candidates: data.pairs.filter((p) => !eligible(p)).length,
    answered: data.answered,
    observed: data.observed,
  });
  const list = (n) => data.pairs.slice(-n).reverse().map(({ id, q, a, uses, by, votes }) => ({ id, q, a, uses, by, votes }));

  // Returns true if the message was one of the brain's commands
  async function handle(msg, text) {
    const info = msg.userInfo;
    const user = info.userName;
    const name = info.displayName;
    const staff = info.isBroadcaster || info.isMod;
    const [first = '', ...args] = text.trim().split(/\s+/);
    const cmd = first.toLowerCase();
    const now = Date.now();

    switch (cmd) {
      case '!learn': {
        if (!staff) return true;
        const [q, ...a] = args.join(' ').split('|');
        if (!learn(q ?? '', a.join('|'), 'manual')) say('Usage: !learn question | answer (a few words each, no links)');
        else say('Learned! I will use that answer.');
        return true;
      }
      case '!unlearn': {
        if (!staff) return true;
        const i = data.pairs.findIndex((p) => p.id === parseInt(args[0], 10));
        if (i < 0) return say('Usage: !unlearn <id> (see the dashboard Brain tab)'), true;
        data.pairs.splice(i, 1);
        mark();
        say('Forgotten.');
        return true;
      }
      case '!bad':
      case '!good': {
        if (!staff) return true;
        if (!lastAnswer || now - lastAnswer.t > 180_000) return say('I have not used a learned answer in the last 3 minutes.'), true;
        const i = data.pairs.findIndex((p) => p.id === lastAnswer.id);
        if (i < 0) return true;
        if (cmd === '!bad') {
          data.pairs.splice(i, 1);
          say('Got it, I forgot that answer.');
        } else {
          data.pairs[i].uses += 3;
          say("Thanks! I'll use that answer more.");
        }
        lastAnswer = null;
        mark();
        return true;
      }
      case '!brain': {
        const sub = (args[0] ?? '').toLowerCase();
        if (staff && (sub === 'on' || sub === 'off')) {
          data.enabled = sub === 'on';
          mark();
          say(`Learned answers are ${sub}.`);
        } else {
          const st = stats();
          say(`🧠 I know ${st.pairs} answers (${st.candidates} still being checked) from ${st.observed} chat messages, and used them ${st.answered} times. Learned answers are ${data.enabled ? 'on' : 'off'}.`);
        }
        return true;
      }
      case '!trending': {
        const counts = new Map();
        for (const x of words) counts.set(x.w, (counts.get(x.w) ?? 0) + 1);
        const top = [...counts].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).slice(0, 5);
        say(top.length ? `🔥 Trending in chat: ${top.map(([w, c]) => `${w} (${c})`).join(', ')}` : 'Nothing is trending yet.');
        return true;
      }
      case '!me': {
        const p = db.profiles[user];
        const s = db.stats?.[user];
        const bits = [];
        if (p?.nick) bits.push(`I call you ${p.nick}`);
        if (p?.game) bits.push(`your favorite game is ${p.game}`);
        if (s) bits.push(`${s.messages} messages`);
        say(bits.length ? `${name}: ${bits.join(', ')}. (!forgetme erases your profile)` : `${name}, I don't know much about you yet. Tell me "call me ..." or "my favorite game is ...".`);
        return true;
      }
      case '!forgetme': {
        delete db.profiles[user];
        touch();
        say(`${name}, I erased your profile.`);
        return true;
      }
      default:
        return false;
    }
  }

  return { handle, observe, answer, markUsed, stats, list };
}
