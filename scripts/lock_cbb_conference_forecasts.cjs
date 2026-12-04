/* Freeze one published regular-season forecast per conference from a dated checkout. */
const fs = require('node:fs');
const path = require('node:path');
const {buildForecast, norm, N} = require('../cbb-conference-forecast.js');
const [lockedOn, output = 'data/cbb-conference-forecast-lock-2026-27.json'] = process.argv.slice(2);
if (!/^2026-12-\d{2}$/.test(lockedOn || '') || fs.existsSync(output)) {
  throw Error('Pass a December 2026 snapshot date and a new output file.');
}
const files = new Map();
async function read(file) {
  if (!files.has(file)) files.set(file, JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')));
  return files.get(file);
}
(async () => {
  const lock = {season:'2026-27',locked_on:lockedOn,simulations:N,men:{},women:{},unavailable:[]};
  for (const [gender, prefix] of [['men','ncaam'],['women','ncaaw']]) {
    const ratings = await read('data/'+prefix+'-2026-27-retro-primary.json');
    if (String(ratings.as_of).slice(0,10)>lockedOn) throw Error('Ratings were published after the lock date.');
    for (const name of [...new Set(ratings.rankings.map(t=>t.conference).filter(Boolean))].sort()) {
      try {
        const {games,rows,missing,provisional,conflicts} = await buildForecast(name,gender==='women',lockedOn,read);
        lock[gender][norm(name)] = {
          conference:name,ratings_as_of:ratings.as_of,fixtures:games.length,
          inferred:provisional,missing_schools:missing,conflicts:conflicts.size,
          rows:rows.map(t=>({id:String(t.team_id),w:t.projectedWins,l:t.projectedLosses,
            title:Number((t.title/N).toFixed(4))}))
        };
      } catch (error) {
        lock.unavailable.push({gender,conference:name,reason:error.message});
      }
    }
  }
  if (!lock.men.americaeast) throw Error('America East lock unavailable.');
  fs.writeFileSync(output, JSON.stringify(lock)+'\n', {flag:'wx'});
  console.log('Locked',Object.keys(lock.men).length,'men’s and',Object.keys(lock.women).length,'women’s conferences');
  for (const entry of lock.unavailable) console.log('Withheld',entry.gender,entry.conference,entry.reason);
})().catch(error=>{console.error(error);process.exitCode=1;});
