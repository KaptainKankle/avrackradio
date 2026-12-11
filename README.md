# AvRack Radio

Website and web player for AvRack Radio: A to Z In Music Genre.

Plain HTML, CSS and JavaScript with no build step and no dependencies, so it runs on GitHub Pages as is.

## What's on the page

- **Player**: plays the Icecast stream, with HQ (256 kbps AAC) and Data saver (64 kbps AAC+) options, album art, and a mini player that follows you down the page.
- **Now playing**: read from Icecast's `status-json.xsl`. If that can't be read, from the title inside the stream itself.
- **Album art**: looked up per song through Apple's free iTunes search (no key needed).
- **Recently played**: from `historyUrl` if set (a JSON list kept by the music server), otherwise the songs played while the page is open.
- **Listen anywhere**: direct secure (https) stream links with copy, `.pls` and `.m3u` downloads.
- **About** and **Contact**: text, genres, email and social links from the config. Empty fields are hidden.

## Change settings

Everything lives in **`js/config.js`**: stream URLs, about text, genres, email and socials.

The site uses the secure Icecast streams only. A page served over https (like GitHub Pages) can only play https streams.

| Stream | Address |
|---|---|
| 256 kbps AAC | `https://stream.avrackradio.com/high` |
| 64 kbps AAC+ | `https://stream.avrackradio.com/mobile` |

## Run it locally

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.
