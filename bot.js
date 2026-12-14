import './env.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { RefreshingAuthProvider } from '@twurple/auth';
import { ChatClient } from '@twurple/chat';
import { ApiClient } from '@twurple/api';
import { createFeatures } from './features.js';
import { startDashboard } from './dashboard.js';
import { createAI } from './ai.js';
import { createExtras } from './extras.js';
import { createBrain } from './brain.js';

const { TWITCH_CLIENT_ID: clientId, TWITCH_CLIENT_SECRET: clientSecret, CHANNEL } = process.env;

// ---------- Settings (edit these) ----------
const COMMANDS = {
  '!fnrank': 'My current Fortnite rank: (update me)',
};
const COMMAND_COOLDOWN_MS = 10_000;
const MOD = {
  enabled: true,
  blockLinks: true, // links from non-subs/non-mods get deleted
  maxCapsRatio: 0.7, // delete messages that are mostly CAPS...
  minCapsLength: 15, // ...but only if at least this long
  repeatLimit: 3, // same message this many times in a row = timeout
  timeoutSeconds: 30,
};
// -------------------------------------------

const auth = new RefreshingAuthProvider({ clientId, clientSecret });
auth.onRefresh((_id, token) => writeFileSync('tokens.json', JSON.stringify(token, null, 2)));
const userId = await auth.addUserForToken(JSON.parse(readFileSync('tokens.json', 'utf8')));
auth.addIntentsToUser(userId, ['chat']);

const api = new ApiClient({ authProvider: auth });
const broadcaster = await api.users.getUserByName(CHANNEL);
if (!broadcaster) throw new Error(`Channel "${CHANNEL}" not found`);

const chat = new ChatClient({ authProvider: auth, channels: [CHANNEL] });
const say = (text) => chat.say(CHANNEL, text);
const features = createFeatures({ say, api, broadcasterId: broadcaster.id, userId, channelName: CHANNEL, builtinCommands: Object.keys(COMMANDS) });
const brain = createBrain({ say, channelName: CHANNEL });
const ai = createAI({ say, channelName: CHANNEL, brain });
const extras = createExtras({ say, api, broadcasterId: broadcaster.id });
startDashboard({ features, handlers: [features, extras, brain, ai], ai, brain, say, channelName: CHANNEL });

// ---------- Subs and gifts ----------
chat.onSub((_c, _u, info) => say(`Thanks for subscribing, ${info.displayName}! Welcome to the squad 🎉`));
chat.onResub((_c, _u, info) =>
  say(`${info.displayName} resubbed for ${info.months} months! Thank you 💜`)
);
chat.onSubGift((_c, _u, info) => {
  if (info.communityGiftId) return; // part of a mass gift: thanked once below
  say(`${info.gifterDisplayName} gifted a sub to ${info.displayName}! Huge thanks 🎁`);
});
chat.onCommunitySub((_c, _u, info) =>
  say(`${info.gifterDisplayName} just gifted ${info.count} subs! Absolute legend 🔥`)
);

// ---------- Raids ----------
chat.onRaid((_c, _u, info) =>
  say(`🎉 Welcome raiders! Thank you ${info.displayName} for the raid of ${info.viewerCount}! Stay and say hi in chat 💜`)
);

// ---------- Messages ----------
const cooldowns = new Map();
const lastMsg = new Map(); // user -> { text, count }

chat.onMessage(async (_channel, user, text, msg) => {
  const info = msg.userInfo;

  // Paid messages: Bits cheers
  if (msg.bits > 0) {
    say(`${info.displayName} cheered ${msg.bits} bits! Thank you 🙌`);
  }

  // Paid messages: Hype Chat
  const paid = msg.tags.get('pinned-chat-paid-amount');
  if (paid) {
    const exp = Number(msg.tags.get('pinned-chat-paid-exponent') ?? 2);
    const amount = (Number(paid) / 10 ** exp).toFixed(exp);
    const currency = msg.tags.get('pinned-chat-paid-currency') ?? '';
    say(`${info.displayName} sent a Hype Chat of ${amount} ${currency}! Thank you 💜`);
  }

  // Moderation
  if (MOD.enabled && (await moderate(user, text, msg))) return;

  brain.observe(msg, text); // learns from your answers, viewer profiles, trending words

  // Extra features (custom commands, points, giveaways, games...)
  if (await features.handle(msg, text)) return;
  if (await extras.handle(msg, text)) return;
  if (await brain.handle(msg, text)) return;
  if (await ai.handle(msg, text)) return;

  // Built-in commands
  const cmd = text.trim().split(/\s+/)[0].toLowerCase();
  if (COMMANDS[cmd]) {
    const now = Date.now();
    if (now - (cooldowns.get(cmd) ?? 0) < COMMAND_COOLDOWN_MS) return;
    cooldowns.set(cmd, now);
    say(COMMANDS[cmd]);
  }
});

// ---------- Moderation ----------
async function moderate(user, text, msg) {
  const info = msg.userInfo;
  if (info.isBroadcaster || info.isMod || info.isVip) return false;

  let reason = null;

  if (MOD.blockLinks && !info.isSubscriber && /(https?:\/\/|www\.|\b\w+\.(com|gg|tv|net|io)\b)/i.test(text)) {
    reason = 'links are not allowed';
  }

  const letters = text.replace(/[^a-z]/gi, '');
  if (!reason && letters.length >= MOD.minCapsLength) {
    const caps = letters.replace(/[^A-Z]/g, '').length / letters.length;
    if (caps > MOD.maxCapsRatio) reason = 'too many caps';
  }

  const prev = lastMsg.get(user);
  const count = prev && prev.text === text ? prev.count + 1 : 1;
  lastMsg.set(user, { text, count });
  if (!reason && count >= MOD.repeatLimit) reason = 'spam';

  if (!reason) return false;

  try {
    await api.asUser(userId, async (ctx) => {
      await ctx.moderation.deleteChatMessages(broadcaster.id, msg.id);
      if (reason === 'spam') {
        await ctx.moderation.banUser(broadcaster.id, {
          userId: info.userId,
          duration: MOD.timeoutSeconds,
          reason,
        });
      }
    });
    if (reason !== 'spam') say(`@${info.displayName}, ${reason} 🙏`);
  } catch (err) {
    console.error('Moderation action failed:', err.message);
  }
  return true;
}

chat.onConnect(() => console.log(`Bot connected to #${CHANNEL}`));
chat.connect();
