// End-to-end smoke test against a running server.
// Run: yarn dev (in another shell), then: babel-node src/scripts/e2e-smoke.js
import axios from 'axios';
import http from 'http';

const BASE = process.env.BASE || 'http://localhost:4000';
const cookieJar = [];
const client = axios.create({
  baseURL: BASE,
  withCredentials: true,
  validateStatus: () => true,
});
client.interceptors.request.use((cfg) => {
  if (cookieJar.length) cfg.headers.Cookie = cookieJar.join('; ');
  return cfg;
});
client.interceptors.response.use((res) => {
  const sc = res.headers['set-cookie'];
  if (sc) sc.forEach(c => cookieJar.push(c.split(';')[0]));
  return res;
});

let pass = 0, fail = 0;
function assert(label, cond, extra) {
  if (cond) { console.log(`  ✓ ${label}`); pass++; }
  else      { console.log(`  ✗ ${label}`, extra ?? ''); fail++; }
}

async function main() {
  console.log('-- health --');
  const h = await client.get('/api/health');
  assert('health 200', h.status === 200);

  console.log('-- login admin --');
  const lg = await client.post('/api/auth/login', { email: 'admin@volleyball.local', password: 'Admin@123' });
  assert('login 200', lg.status === 200, lg.data);
  assert('login user.role=ADMIN', lg.data?.user?.role === 'ADMIN');

  console.log('-- create teams --');
  const t1 = await client.post('/api/teams', { name: 'E2E Home Team', shortName: 'HOM', color: '#1A3E8C' });
  assert('home team created', t1.status === 201, t1.data);
  const homeId = t1.data.team.id;
  const t2 = await client.post('/api/teams', { name: 'E2E Away Team', shortName: 'AWY', color: '#FFD000' });
  assert('away team created', t2.status === 201, t2.data);
  const awayId = t2.data.team.id;

  console.log('-- add 7 players to each team --');
  const homePids = [];
  const awayPids = [];
  for (let n = 1; n <= 7; n++) {
    const ph = await client.post(`/api/teams/${homeId}/players`, { jerseyNumber: n, fullName: `Home P${n}`, position: 'OH' });
    homePids.push(ph.data.player.id);
    const pa = await client.post(`/api/teams/${awayId}/players`, { jerseyNumber: n, fullName: `Away P${n}`, position: 'OH' });
    awayPids.push(pa.data.player.id);
  }
  assert('rosters built', homePids.length === 7 && awayPids.length === 7);

  console.log('-- create match --');
  const m = await client.post('/api/matches', { homeTeamId: homeId, awayTeamId: awayId });
  assert('match created', m.status === 201, m.data);
  const matchId = m.data.match.id;

  console.log('-- start match --');
  const start = await client.post(`/api/matches/${matchId}/start`, {
    lineupHome: homePids.slice(0, 6),
    lineupAway: awayPids.slice(0, 6),
    servingSide: 'HOME',
  });
  assert('start 200', start.status === 200, start.data);

  console.log('-- record 25 KILLs by HOME -> wins set 1 25-0 --');
  const homeKiller = homePids[3];
  for (let i = 1; i <= 25; i++) {
    const r = await client.post(`/api/matches/${matchId}/events`, {
      type: 'ATTACK', result: 'KILL', actorSide: 'HOME', playerId: homeKiller,
    });
    assert(`event ${i} 201`, r.status === 201, r.data);
    if (r.status !== 201) return;
  }

  console.log('-- verify scoreboard --');
  const sb = await client.get(`/api/matches/${matchId}`);
  assert('scoreboard 200', sb.status === 200);
  assert('match.status LIVE (set 1 closed, set 2 ready)', sb.data.match.status === 'LIVE', sb.data.match.status);
  assert('setsWonHome=1', sb.data.match.setsWon.home === 1, sb.data.match.setsWon);
  assert('currentSetNumber=2', sb.data.match.currentSetNumber === 2, sb.data.match.currentSetNumber);
  const set1 = sb.data.sets.find(s => s.setNumber === 1);
  assert('set1 status FINISHED', set1?.status === 'FINISHED');
  assert('set1 score 25-0', set1?.scoreHome === 25 && set1?.scoreAway === 0);

  console.log('-- start set 2 (need new lineup since prev set finished) --');
  const ns = await client.post(`/api/matches/${matchId}/start-next-set`, {
    lineupHome: homePids.slice(0, 6),
    lineupAway: awayPids.slice(0, 6),
    servingSide: 'AWAY',
  });
  assert('next-set 200', ns.status === 200, ns.data);

  console.log('-- record one ATTACK ERROR (HOME) -> AWAY scores, side-out, AWAY rotates --');
  const r1 = await client.post(`/api/matches/${matchId}/events`, {
    type: 'ATTACK', result: 'ERROR', actorSide: 'HOME', playerId: homeKiller,
  });
  assert('terminal error 201', r1.status === 201, r1.data);
  const sb2 = await client.get(`/api/matches/${matchId}`);
  const set2 = sb2.data.sets.find(s => s.setNumber === 2);
  assert('set2 score 0-1', set2?.scoreHome === 0 && set2?.scoreAway === 1);
  assert('servingSide AWAY', set2?.servingSide === 'AWAY');

  console.log('-- step back -> away point should disappear --');
  const sbk = await client.post(`/api/matches/${matchId}/step-back`);
  assert('step-back 200', sbk.status === 200, sbk.data);
  const sb3 = await client.get(`/api/matches/${matchId}`);
  const set2b = sb3.data.sets.find(s => s.setNumber === 2);
  assert('set2 score back to 0-0', set2b?.scoreHome === 0 && set2b?.scoreAway === 0, set2b);
  assert('servingSide back to AWAY (start of set)', set2b?.servingSide === 'AWAY', set2b?.servingSide);

  console.log('-- substitute (HOME) --');
  const sub = await client.post(`/api/matches/${matchId}/substitute`, {
    side: 'HOME', courtPlayerId: homePids[0], benchPlayerId: homePids[6],
  });
  assert('sub 200', sub.status === 200, sub.data);
  const sb4 = await client.get(`/api/matches/${matchId}`);
  const set2c = sb4.data.sets.find(s => s.setNumber === 2);
  assert('home P1 swapped', set2c?.lineupHome?.[0] === homePids[6]);
  assert('subsUsedHome=1', set2c?.subsUsedHome === 1);

  console.log('\n=========================');
  console.log(`Passed: ${pass}   Failed: ${fail}`);
  console.log('=========================');
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => { console.error('e2e crashed:', e?.response?.data || e); process.exit(2); });
