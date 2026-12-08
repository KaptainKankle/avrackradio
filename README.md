# AvRack Radio

Website and web player for AvRack Radio: A to Z In Music Genre.

Plain HTML, CSS and JavaScript with no build step and no dependencies, so it runs on GitHub Pages as is.

## What's on the page

- **Player**: plays the Icecast stream, with HQ (256 kbps AAC) and Data saver (64 kbps AAC+) options, album art, and a mini player that follows you down the page.
- **Now playing**: read from Icecast's `status-json.xsl`. If that can't be read, from the title inside the stream itself.
- **Album art**: looked up per song through Apple's free iTunes search (no key needed).
- **Recently played**: from `historyUrl` if set (a JSON list kept by the music server), otherwise the songs played while the page is open.
- **Listen anywhere**: direct Icecast and SHOUTcast links with copy, `.pls` and `.m3u` downloads.
- **About** and **Contact**: text, genres, email and social links from the config. Empty fields are hidden.

## Change settings

Everything lives in **`js/config.js`**: stream URLs, about text, genres, email and socials.

The web player uses **Icecast only**. A page served over https (like GitHub Pages) can only play https streams, and SHOUTcast v1 can't be put behind https. SHOUTcast stays in the direct links, where http is fine.

| Server | 256 kbps AAC | 64 kbps AAC+ |
|---|---|---|
| Icecast KH | `:15850/high` | `:15850/mobile` |
| SHOUTcast DNAS v1.9.8 | `:8000/;` | `:8010/;` |

All on `stream.avrackradio.com`. On DNAS v1 the `;` matters: without it a browser gets the admin page instead of audio.

## Run it locally

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. Locally the page is http, so the http streams play.
