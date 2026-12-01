const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./mockgas');
const { ctx, sheets } = makeEnv();
const sig = require('./sigmock');
ctx.setup();
sheets.Settings.data.forEach(r => { if (r[0] === 'GoogleClientId') r[1] = 'cid'; if (r[0] === 'TeacherPassword') r[1] = 'pw123'; });
const ROOT = path.join(__dirname, '..');
const FAIL = process.env.FAIL_SUBMIT === '1';
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api') {
    const send = o => { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(o.content); };
    if (req.method === 'GET') return send(ctx.doGet({ parameter: Object.fromEntries(u.searchParams) }));
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      if (global.failSubmit && body.includes('submitScore')) { res.writeHead(500); return res.end(); }
      if (global.failLogins > 0 && body.includes('"login"')) { global.failLogins--; res.writeHead(500); return res.end(); }
      send(ctx.doPost({ postData: { contents: body } }));
    });
    return;
  }
  if (u.pathname === '/sig') { // room signaling (apps-script/Signal.gs)
    let body = ''; req.on('data', d => body += d); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(sig(body)); });
    return;
  }
  if (u.pathname === '/__admin') { sheets.Admins.data.push([u.searchParams.get('email'), 'YES', '']); res.end('ok'); return; }
  if (u.pathname === '/__gift') { sheets.CoinGifts.data.push([u.searchParams.get('who'), Number(u.searchParams.get('n')), '']); res.end('ok'); return; }
  if (u.pathname === '/__scores') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(sheets.Scores.data)); return; }
  if (u.pathname === '/__set') { sheets.Settings.data.find(r => r[0] === u.searchParams.get('k'))[1] = u.searchParams.get('v'); ctx.CacheService.getScriptCache().remove('leaderboard'); ctx.CacheService.getScriptCache().remove('config'); res.end('ok'); return; }
  // simulate a busy school server: the next n sign-ins get HTTP 500 / Google answers "busy" n times / the lock is taken
  if (u.pathname === '/__busy') {
    global.failLogins = Number(u.searchParams.get('login') || 0);
    ctx.__googleBusy = Number(u.searchParams.get('google') || 0);
    ctx.__lockBusy = u.searchParams.get('lock') === '1';
    res.end('ok'); return;
  }
  // typing test: change a TestSettings value / read the TestAttempts + TestResults tabs
  if (u.pathname === '/__testset') {
    ctx.setupTest_(); sheets.TestSettings.data.find(r => r[0] === u.searchParams.get('k'))[1] = u.searchParams.get('v');
    ctx.CacheService.getScriptCache().remove('testcfg'); ctx.CacheService.getScriptCache().remove('config'); res.end('ok'); return;
  }
  if (u.pathname === '/__testteacher') { ctx.setupTest_(); sheets.TestTeachers.data.push([u.searchParams.get('email'), u.searchParams.get('name') || '', '']); res.end('ok'); return; }
  if (u.pathname === '/__testdata') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ attempts: (sheets.TestAttempts || {}).data, results: (sheets.TestResults || {}).data })); return; }
  if (u.pathname === '/__fail') { global.failSubmit = u.searchParams.get('on') === '1'; res.end('ok'); return; }
  let p = u.pathname.startsWith('/__t/') ? path.join(__dirname, u.pathname.slice(5)) : path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  let data = fs.readFileSync(p);
  if (p.endsWith('config.js')) data = data.toString().replace(/APPS_SCRIPT_URL: "[^"]*"/, 'APPS_SCRIPT_URL: "http://localhost:8123/api"').replace('PEER_SERVER: null', 'PEER_SERVER: null, SIGNAL_URL: "http://localhost:8123/sig"');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  res.end(data);
}).listen(8123, () => console.log('mock on 8123'));
