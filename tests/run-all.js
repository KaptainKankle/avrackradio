// Runs every AvRack test suite against the local copy (or a URL) and prints a summary.
//   node tests/run-all.js                    → http://localhost:8080/ (start tests/devserver.py first)
//   node tests/run-all.js https://avrackradio.com/   → the live site (receiver preview + cast suite use localhost)
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const url = process.argv[2] || 'http://localhost:8080/';
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });

// [file, takes a URL argument?, what it covers]
const suites = [
  ['casttest.js', false, 'Chromecast: 28 scenarios with a fake Cast library (start, stop, two tabs, lock, re-join...)'],
  ['castrefresh.js', true, 'Chromecast: page stays "playing" after a Recently played refresh (the v43 bug)'],
  ['apcard.js', false, 'AirPlay: basic card flow (play, AirPlay button, stop, play)'],
  ['apstop.js', true, 'AirPlay card: Stop pauses and keeps the TV, Play restarts the card, slow TV re-take'],
  ['apsync.js', true, 'AirPlay card: titles follow the TV (and fall back to live on bad readings)'],
  ['fullscreen.js', true, 'Phones: full-screen player (open, close 4 ways, real full screen on Android)'],
  ['lockfs.js', true, 'Phones: casting + full screen + long lock → page reloads and re-joins'],
  ['install.js', true, 'Phones: "Get the app" card (Android install, iPhone tip, when it must not show)'],
  ['share.js', true, 'Share button (phone share sheet, computer copies the link)'],
  ['stats.js', true, 'Stats view: top artists today / this week, without stopping the music'],
  ['menu.js', true, 'Phone menu: the ☰ button opens all the sections, closes 4 ways; computers keep the bar'],
  ['mbpending.js', true, 'Covers: waits while the music PC looks a song up on MusicBrainz, so Apple never flashes first'],
  ['popout.js', true, 'Computers: Pop out (floating player, player window), one player at a time; never on phones/iPads'],
  ['listening.js', true, "The owner's listening-stats page (listening.html): not linked, noindex, every stream + totals, tabs, charts"],
];

let pass = 0, fail = 0;
for (const [file, takesUrl, what] of suites) {
  console.log('\n=== ' + file + ' — ' + what);
  const r = spawnSync(process.execPath, [path.join(__dirname, file)].concat(takesUrl ? [url] : []), { encoding: 'utf8', timeout: 15 * 60 * 1000 });
  const out = (r.stdout || '') + (r.stderr || '');
  process.stdout.write(out.replace(/  \(\{.*$/gm, ''));   // hide the long detail JSON
  pass += (out.match(/^PASS /gm) || []).length;
  fail += (out.match(/^FAIL /gm) || []).length;
  if (r.status !== 0) { fail++; console.log('!! ' + file + ' crashed (exit ' + r.status + ')'); }
  if (file === 'apcard.js' && !/errors \[\]/.test(out)) { fail++; console.log('!! apcard.js reported page errors'); }
}
console.log('\n===== ' + pass + ' passed, ' + fail + ' failed =====');
process.exit(fail ? 1 : 0);
