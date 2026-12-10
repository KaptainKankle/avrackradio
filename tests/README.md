# AvRack site tests

Browser tests that act out the tricky device behavior (Chromecast, AirPlay, phones) in Chrome,
so changes can be checked **before** they go live. They were built while fixing real bugs the
owner found on his Pixel, iPad and TVs (December 2026), and each one reproduces one of them.

What a test can't do: talk to a real Chromecast or AirPlay TV. These simulate them (a fake Cast
library, a fake "wireless" flag on the card video). After a device change, still try it on the
real devices.

## Run them

One-time setup (in this `tests` folder):

    npm install

Then, in two windows:

    python devserver.py .. 8080      # serves the site at http://localhost:8080 (no caching)
    node run-all.js                  # every suite against the local copy; ~10 minutes

Or check the live site: `node run-all.js https://avrackradio.com/`

They use the installed Google Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`);
set `CHROME` to another path if needed. Screenshots land in `tests/out/`.

## The suites

| File | Covers |
|---|---|
| `fakecast.js` | The fake Google Cast sender library the cast tests use (served in place of gstatic's) |
| `casttest.js` | 28 Chromecast scenarios: start, Stop/Play, a second tab joining, missed updates, reload with no media handle, dead handle after a lock, long lock re-join |
| `castrefresh.js` | The v43 bug: the page showed "stopped" while casting after a Recently played refresh |
| `apcard.js` | AirPlay: play, AirPlay button (card video + picker), stop, play |
| `apstop.js` | AirPlay card: Stop pauses but keeps the TV; Play brings the card back; the TV is slow to re-take it |
| `apsync.js` | AirPlay card: titles follow what the TV plays (offset `TV_EXTRA_MS`), fall back to live on bad readings |
| `fullscreen.js` | Phones: full-screen player (cover/mini player to open; chevron, swipe, back, Escape to close; real full screen on Android) |
| `lockfs.js` | Phones: casting in full screen, locked 30+ s, unlocked → the page reloads to re-join |
| `install.js` | Phones: the "Get the app" card (Android install prompt, iPhone tip, never in the app/full screen/computers) |
| `share.js` | The Share button (share sheet on phones, copy the link on computers) |
| `receiver-preview.js` | Screenshots of the Chromecast screen before/after a screen-saver swap (look at `out/receiver-*.png`) |
| `installable.js` | Asks Chrome whether the live site is installable as an app (expects no errors) |

Note: headless Chrome draws the Chromecast screen blank unless it runs with `--disable-gpu`
(`receiver-preview.js` does that).
