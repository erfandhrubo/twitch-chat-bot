import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { db, SOCIAL_KEYS, normalizeSocial, setSocial, socialsLine } from './features.js';

// ---------- Settings ----------
const PASSWORD = process.env.DASHBOARD_PASSWORD ?? ''; // set DASHBOARD_PASSWORD in your .env file to turn the dashboard on
const PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
// ------------------------------

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bot Dashboard</title>
<style>
:root{--bg:#f6f5fb;--card:#fff;--fg:#1b1830;--mut:#625f7a;--line:#e2e0ee;--ac:#7c3aed;--acf:#fff;color-scheme:light}
@media(prefers-color-scheme:dark){:root{--bg:#0f0d1a;--card:#1a1730;--fg:#f0eefc;--mut:#a9a5c4;--line:#2d2a48;--ac:#a78bfa;--acf:#14102a;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:16px 14px 60px}h1{font-size:1.3rem;margin:6px 0 12px}
.tabs{display:flex;gap:6px;overflow-x:auto;margin-bottom:14px}
button,input,select{font:inherit;color:inherit}
.tab,.btn{border:0;border-radius:999px;padding:8px 14px;background:var(--card);border:1px solid var(--line);white-space:nowrap;cursor:pointer}
.tab.on,.btn.pri{background:var(--ac);color:var(--acf);border-color:var(--ac)}
.btn.del{color:#d33}
input,select{width:100%;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);margin:4px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}
.card h2{font-size:1rem;margin:0 0 8px}.row{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)}
.row:last-child{border:0}.row span{overflow-wrap:anywhere}.mut{color:var(--mut);font-size:.9rem}
.grid{display:flex;flex-wrap:wrap;gap:8px}.wide{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.9rem}
td,th{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
#toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--ac);color:var(--acf);padding:8px 16px;border-radius:999px;opacity:0;transition:.2s;pointer-events:none}
#toast.show{opacity:1}
</style></head><body><main>
<h1>Bot Dashboard</h1>
<div id="login" class="card"><h2>Password</h2><input id="pw" type="password" autocomplete="current-password"><button class="btn pri" onclick="login()">Open</button><p id="lerr" class="mut"></p></div>
<div id="app" hidden>
<div class="tabs" id="tabs"></div><div id="view"></div></div>
<div id="toast"></div></main>
<script>
var pass=sessionStorage.getItem('p')||'',data={},tab='Quick';
var $=function(s){return document.querySelector(s)};
function h(t,p){var e=document.createElement(t);p=p||{};for(var k in p){if(k==='text')e.textContent=p[k];else if(k.slice(0,2)==='on')e[k]=p[k];else e.setAttribute(k,p[k])}
for(var i=2;i<arguments.length;i++){var c=arguments[i];if(c)e.appendChild(c)}return e}
function toast(m){var t=$('#toast');t.textContent=m;t.className='show';setTimeout(function(){t.className=''},1800)}
function api(path,body){return fetch(path,{method:body?'POST':'GET',headers:{'x-pass':pass,'content-type':'application/json'},body:body?JSON.stringify(body):undefined})
.then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Error');return j})})}
function load(){return api('/api/data').then(function(d){data=d;$('#login').hidden=true;$('#app').hidden=false;draw()})}
function login(){pass=$('#pw').value;sessionStorage.setItem('p',pass);load().catch(function(e){$('#lerr').textContent=e.message})}
function run(text,msg){return api('/api/run',{text:text}).then(load).then(function(){toast(msg||'Done')}).catch(function(e){toast(e.message)})}
function say(text){return api('/api/say',{text:text}).then(function(){toast('Sent to chat')}).catch(function(e){toast(e.message)})}
function field(ph,id,type){return h('input',{placeholder:ph,id:id,type:type||'text'})}
function val(id){return document.getElementById(id).value.trim()}
function btn(label,fn,cls){return h('button',{class:'btn '+(cls||''),text:label,onclick:fn})}
function card(title){var c=h('div',{class:'card'});if(title)c.appendChild(h('h2',{text:title}));for(var i=1;i<arguments.length;i++)c.appendChild(arguments[i]);return c}
var TABS={
Quick:function(v){
 v.appendChild(card('Say in chat',field('Message','say'),btn('Send',function(){say(val('say'))},'pri')));
 var col=h('select',{id:'col'});['primary','blue','green','orange','purple'].forEach(function(c){col.appendChild(h('option',{text:c}))});
 v.appendChild(card('Announcement',field('Announcement text','ann'),col,btn('Post',function(){run('!announce '+val('col')+' '+val('ann'),'Announced')},'pri')));
 v.appendChild(card('Giveaway',h('div',{class:'grid'},btn('Start',function(){run('!giveaway start')}),btn('Count',function(){run('!giveaway count')}),btn('Draw winner',function(){run('!giveaway draw')},'pri'),btn('End',function(){run('!giveaway end')}))));
 v.appendChild(card('Betting',field('Options, separated by /','bet'),h('div',{class:'grid'},btn('Open',function(){run('!bet open '+val('bet'))},'pri'),btn('Cancel',function(){run('!bet cancel')})),field('Winning option number','win','number'),btn('Pay out',function(){run('!bet win '+val('win'))})))},
Commands:function(v){
 var l=card('Custom commands'),n=Object.keys(data.commands);if(!n.length)l.appendChild(h('p',{class:'mut',text:'None yet.'}));
 n.forEach(function(k){l.appendChild(h('div',{class:'row'},h('span',{text:k+'  '+data.commands[k]}),btn('Delete',function(){run('!delcom '+k)},'del')))});v.appendChild(l);
 v.appendChild(card('Add or edit',field('!name','cn'),field('Reply text ({user} = viewer name)','ct'),btn('Save',function(){var k=val('cn').toLowerCase();run((k in data.commands?'!editcom ':'!addcom ')+k+' '+val('ct'),'Saved')},'pri')))},
Timers:function(v){
 var l=card('Timed messages');if(!data.timers.length)l.appendChild(h('p',{class:'mut',text:'None yet.'}));
 data.timers.forEach(function(t,i){l.appendChild(h('div',{class:'row'},h('span',{text:'#'+(i+1)+' every '+t.minutes+'m: '+t.text}),btn('Delete',function(){run('!deltimer '+(i+1))},'del')))});v.appendChild(l);
 v.appendChild(card('Add timer',field('Minutes','tm','number'),field('Message','tt'),btn('Add',function(){run('!addtimer '+val('tm')+' '+val('tt'),'Added')},'pri')))},
Quotes:function(v){
 var l=card('Quotes');if(!data.quotes.length)l.appendChild(h('p',{class:'mut',text:'None yet.'}));
 data.quotes.forEach(function(q,i){l.appendChild(h('div',{class:'row'},h('span',{text:'#'+(i+1)+' '+q}),btn('Delete',function(){run('!delquote '+(i+1))},'del')))});v.appendChild(l);
 v.appendChild(card('Add quote',field('Quote text','qt'),btn('Add',function(){run('!addquote '+val('qt'),'Added')},'pri')))},
AI:function(v){
 var on=data.ai&&data.ai.enabled;
 v.appendChild(card('AI replies',h('p',{class:'mut',text:'Status: '+(on?'ON':'OFF')+' ('+(data.ai?data.ai.mode:'?')+' mode)'}),h('div',{class:'grid'},btn('Turn on',function(){run('!ai on')},'pri'),btn('Turn off',function(){run('!ai off')}))));
 v.appendChild(card('Test a question',field('Type a question','aq'),btn('Ask',function(){api('/api/ask',{text:val('aq')}).then(function(r){$('#aout').textContent=r.answer||'(no reply, the bot would stay silent)'}).catch(function(e){toast(e.message)})},'pri'),h('p',{class:'mut',id:'aout'})));
 var l=card('Taught answers');if(!data.faq.length)l.appendChild(h('p',{class:'mut',text:'None yet. Teach the bot below.'}));
 data.faq.forEach(function(f,i){l.appendChild(h('div',{class:'row'},h('span',{text:'#'+(i+1)+' ['+f.words+'] '+f.answer}),btn('Delete',function(){run('!unteach '+(i+1))},'del')))});v.appendChild(l);
 v.appendChild(card('Teach the bot',field('Trigger words, separated by commas','fw'),field('Answer','fa'),btn('Save',function(){run('!teach '+val('fw')+' | '+val('fa'),'Saved')},'pri')))},
Fun:function(v){
 v.appendChild(card('Trivia',h('div',{class:'grid'},btn('Start trivia',function(){run('!trivia','Trivia started')},'pri'),btn('Stop',function(){run('!trivia stop')}))));
 v.appendChild(card('Auto features (welcome back, hype, icebreakers)',h('p',{class:'mut',text:'Status: '+(data.extrasOn?'ON':'OFF')}),h('div',{class:'grid'},btn('Turn on',function(){run('!extras on')},'pri'),btn('Turn off',function(){run('!extras off')}))));
 v.appendChild(card('Post to chat',h('div',{class:'grid'},btn('Joke',function(){run('!joke')}),btn('Fun fact',function(){run('!fact')}),btn('Coin flip',function(){run('!coinflip')}),btn('Dice',function(){run('!dice')}),btn('Commands list',function(){run('!commands')}))))},
Brain:function(v){
 var b=data.brain||{pairs:0,answered:0,enabled:true};
 v.appendChild(card('Learning brain',h('p',{class:'mut',text:b.pairs+' ready answers, '+(b.candidates||0)+' still being checked, from '+(b.observed||0)+' chat messages read. Used '+b.answered+' times. Learned answers are '+(b.enabled?'ON':'OFF')+'.'}),h('div',{class:'grid'},btn('Brain on',function(){run('!brain on')},'pri'),btn('Brain off',function(){run('!brain off')}))));
 v.appendChild(card('Chatty mode (replies on its own, no ! needed)',h('p',{class:'mut',text:'Status: '+(data.ai&&data.ai.chatty?'ON':'OFF')}),h('div',{class:'grid'},btn('Chatty on',function(){run('!chatty on')},'pri'),btn('Chatty off',function(){run('!chatty off')}))));
 v.appendChild(card('Teach a pair',field('A question viewers might ask','bq'),field('Your answer','ba'),btn('Save',function(){run('!learn '+val('bq')+' | '+val('ba'),'Saved')},'pri')));
 var l=card('Learned answers (newest first)');if(!data.pairs.length)l.appendChild(h('p',{class:'mut',text:'Nothing yet. Answer viewers in chat and the bot learns from you.'}));
 data.pairs.forEach(function(p){l.appendChild(h('div',{class:'row'},h('span',{text:'Q: '+p.q+'  A: '+p.a+'  ('+p.by+', '+p.votes+' votes, used '+p.uses+'x)'}),btn('Delete',function(){run('!unlearn '+p.id)},'del')))});v.appendChild(l)},
Socials:function(v){
 var s=data.socials||{},c=card('Social links');
 c.appendChild(h('p',{class:'mut',text:'Used by !socials, !discord, !twitter and the other link commands, and by the AI. Leave a box empty to remove a link.'}));
 [['twitter','Twitter / X handle'],['instagram','Instagram handle'],['youtube','YouTube @handle or link'],['tiktok','TikTok handle'],['discord','Discord invite link (https://discord.gg/...)'],['nicknames','Names viewers use for you, separated by commas']].forEach(function(f){
  c.appendChild(h('div',{class:'mut',text:f[1]}));var i=field(f[1],'s_'+f[0]);i.value=s[f[0]]||'';c.appendChild(i)});
 c.appendChild(btn('Save',function(){var b={};['twitter','instagram','youtube','tiktok','discord','nicknames'].forEach(function(k){b[k]=val('s_'+k)});
  api('/api/socials',b).then(load).then(function(){toast('Saved')}).catch(function(e){toast(e.message)})},'pri'));
 v.appendChild(c);
 v.appendChild(card('What !socials shows in chat',h('p',{class:'mut',text:data.socialsLine||'(no links set yet)'})))},
Viewers:function(v){
 var t=h('table',{},h('tr',{},h('th',{text:'Viewer'}),h('th',{text:'XP'}),h('th',{text:'Watched'}),h('th',{text:'Msgs'}),h('th',{text:'Points'})));
 data.viewers.forEach(function(x){t.appendChild(h('tr',{},h('td',{text:x.name}),h('td',{text:x.xp}),h('td',{text:x.minutes+'m'}),h('td',{text:x.messages}),h('td',{text:x.points})))});
 v.appendChild(card('Top 50 by XP',h('div',{class:'wide'},t)));
 v.appendChild(card('Give points or XP',field('Viewer name','vn'),field('Amount (negative to remove)','va','number'),h('div',{class:'grid'},btn('Points',function(){run('!addpoints '+val('vn')+' '+val('va'),'Updated')},'pri'),btn('XP',function(){run('!addxp '+val('vn')+' '+val('va'),'Updated')}))))}
};
function draw(){var tb=$('#tabs');tb.textContent='';Object.keys(TABS).forEach(function(k){tb.appendChild(h('button',{class:'tab'+(k===tab?' on':''),text:k,onclick:function(){tab=k;draw()}}))});
var v=$('#view');v.textContent='';TABS[tab](v)}
if(pass)load().catch(function(){sessionStorage.removeItem('p')});
</script></body></html>`;

const fails = new Map(); // ip -> { n, until }

// Saves social links from the dashboard without posting anything to chat
function saveSocials(body) {
  const clean = {};
  for (const k of SOCIAL_KEYS) {
    if (!(k in body)) continue;
    const r = normalizeSocial(k, body[k]);
    if (!r.ok) return { ok: false, error: r.error };
    clean[k] = r.value;
  }
  for (const [k, v] of Object.entries(clean)) setSocial(k, v);
  return { ok: true };
}

const okPass = (given) => {
  const a = Buffer.from(String(given));
  const b = Buffer.from(PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b);
};
const readBody = (req) =>
  new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => {
      d += c;
      if (d.length > 20_000) req.destroy();
    });
    req.on('end', () => resolve(d));
  });
const snapshot = (ai, brain) => ({
  socials: db.socials,
  socialsLine: socialsLine(),
  brain: brain?.stats(),
  pairs: brain?.list(100) ?? [],
  extrasOn: db.extras?.enabled !== false,
  ai: ai?.status(),
  faq: db.faq ?? [],
  commands: db.commands,
  timers: db.timers.map((t) => ({ minutes: t.minutes, text: t.text })),
  quotes: db.quotes,
  viewers: Object.entries(db.stats)
    .sort((a, b) => b[1].xp - a[1].xp)
    .slice(0, 50)
    .map(([login, s]) => ({
      name: s.name ?? login,
      xp: s.xp,
      minutes: s.minutes,
      messages: s.messages,
      points: db.points[login] ?? 0,
    })),
});

export function startDashboard({ features, handlers, ai, brain, say, channelName }) {
  const chain = handlers ?? [features];
  if (!PASSWORD) {
    console.log('Dashboard is off. Add DASHBOARD_PASSWORD=your_password to your .env file to turn it on.');
    return;
  }
  // Dashboard actions run as the broadcaster, so every mod command works from here
  const me = {
    userInfo: { userName: channelName.toLowerCase(), displayName: channelName, isBroadcaster: true, isMod: true },
  };

  createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, {
        'content-type': type + '; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(body);
    };
    if (req.method === 'GET' && req.url === '/') return send(200, PAGE, 'text/html');

    const ip = req.socket.remoteAddress;
    const f = fails.get(ip);
    if (f && f.until > Date.now()) return send(429, '{"error":"Too many attempts. Wait 5 minutes."}');
    if (!okPass(req.headers['x-pass'] ?? '')) {
      const n = (f?.n ?? 0) + 1;
      fails.set(ip, { n, until: n >= 5 ? Date.now() + 300_000 : 0 });
      return send(401, '{"error":"Wrong password"}');
    }
    fails.delete(ip);

    try {
      if (req.method === 'GET' && req.url === '/api/data') return send(200, JSON.stringify(snapshot(ai, brain)));
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)) || '{}');
        if (req.url === '/api/socials') {
          const r = saveSocials(body);
          return send(r.ok ? 200 : 400, JSON.stringify(r.ok ? { ok: true } : { error: r.error }));
        }
        const text = body.text;
        const t = typeof text === 'string' ? text.trim() : '';
        if (!t || t.length > 450 || t.startsWith('/')) return send(400, '{"error":"Invalid text"}');
        if (req.url === '/api/say') {
          await say(t);
          return send(200, '{"ok":true}');
        }
        if (req.url === '/api/ask' && ai) return send(200, JSON.stringify({ answer: await ai.preview(t) }));
        if (req.url === '/api/run' && t.startsWith('!')) {
          for (const h of chain) if (await h.handle(me, t)) break;
          return send(200, '{"ok":true}');
        }
      }
      send(404, '{"error":"Not found"}');
    } catch (e) {
      console.error('Dashboard error:', e.message);
      send(500, '{"error":"Server error"}');
    }
  }).listen(PORT, '0.0.0.0', () => console.log('Dashboard running on port ' + PORT));
}
