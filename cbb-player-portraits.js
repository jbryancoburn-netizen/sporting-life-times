/* Current-season portrait additions certified by same-team source evidence. */
(function (w) {
  'use strict';
  const root = 'data/cbb-player-portraits-2026-27/';
  const pending = new Map(), teams = new Map();
  const normal = name => String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
  const safe = val => {
    try { const u = new URL(val); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; }
    catch { return ''; }
  };
  const keyOf = (gender, team) => /^(men|women)$/.test(gender) && /^\d+$/.test(String(team)) ? gender+'/'+team : '';
  const fetchJSON = async path => {
    const response = await fetch(root+path, {cache:'no-cache', signal:AbortSignal.timeout(5000)});
    if (!response.ok) return null;
    return response.json();
  };
  let index;
  async function load(gender, team) {
    const key = keyOf(gender,team);
    if (!key) return;
    if (!pending.has(key)) {
      pending.set(key,(async () => {
        index ||= fetchJSON('index.json').catch(() => null);
        const list = await index;
        if (list?.season !== '2026-27' || !list[gender]?.includes(String(team))) return;
        const data = await fetchJSON(key+'.json');
        if (!data || typeof data !== 'object') return false;
        teams.set(key,data);
        return true;
      })().catch(() => {}));
    }
    return pending.get(key);
  }
  function url(gender,team,name,athleteId) {
    const book=teams.get(keyOf(gender,team));
    const exact=normal(name);
    const row=book && Object.prototype.hasOwnProperty.call(book,exact) ? book[exact] : null;
    if (athleteId && row?.id && String(athleteId)!==String(row.id)) return '';
    return safe(row?.url);
  }
  w.SLTCBBPlayerPortraits={load,url};
})(window);
