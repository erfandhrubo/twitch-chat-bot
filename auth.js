// One-time login for headless servers (VPS) - works from a phone browser.
// Prints a link, you approve in your browser, then paste the address back here.
import './env.js';
import { writeFileSync } from 'node:fs';
import readline from 'node:readline/promises';

const { TWITCH_CLIENT_ID: id, TWITCH_CLIENT_SECRET: secret } = process.env;
const REDIRECT = 'http://localhost:3000';
const SCOPES = [
  'chat:read',
  'chat:edit',
  'moderator:manage:chat_messages',
  'moderator:manage:banned_users',
  'moderator:read:followers',
  'moderator:manage:announcements',
  'moderator:read:chatters',
];

const url =
  'https://id.twitch.tv/oauth2/authorize?' +
  new URLSearchParams({
    client_id: id,
    redirect_uri: REDIRECT,
    response_type: 'code',
    scope: SCOPES.join(' '),
  });

console.log('\n1) Open this link in your phone browser and log in as the account the bot will chat as:\n\n' + url + '\n');
console.log('2) After you approve, the page will fail to load. That is normal.');
console.log('   Copy the FULL address from your browser bar and paste it below.\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = (await rl.question('Paste the address here: ')).trim();
rl.close();

const code = (answer.match(/code=([^&\s]+)/) ?? [])[1] ?? answer;

const r = await fetch('https://id.twitch.tv/oauth2/token', {
  method: 'POST',
  body: new URLSearchParams({
    client_id: id,
    client_secret: secret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: REDIRECT,
  }),
});
const t = await r.json();
if (!t.access_token) {
  console.error('Auth failed:', JSON.stringify(t));
  process.exit(1);
}

writeFileSync(
  'tokens.json',
  JSON.stringify(
    {
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      scope: SCOPES,
      expiresIn: 0,
      obtainmentTimestamp: 0,
    },
    null,
    2
  )
);
console.log('\nSaved tokens.json. Now run: npm start');
