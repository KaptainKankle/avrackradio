# AvRack Radio

Website and web player for AvRack Radio: A to Z in music genre.

Plain HTML, CSS and JavaScript with no build step and no dependencies, so it runs on GitHub Pages as is.

## Change stream addresses

Edit **`js/config.js`**. Everything else (the player, the stream link cards, the `.pls`/`.m3u` downloads) is built from it.

- `preferredServer`: which server the web player tries first. If it can't connect, it falls back to the other one.
- `streams.high`: the 256 kbps AAC stream, used by the web player.
- `streams.mobile`: the 64 kbps AAC+ stream, listed for people using their own player.
- `statusUrl`: where "Now playing" comes from. Icecast uses `status-json.xsl`; SHOUTcast DNAS v2 uses `stats?sid=N&json=1`.

## Run it locally

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080.

## Notes

- **https vs http:** GitHub Pages serves sites over https, and browsers block an http audio stream on an https page. The web player needs https stream URLs (Icecast can serve TLS itself, or put the streams behind a reverse proxy with a certificate). The direct links work either way.
- **Now playing (Icecast)** reads `status-json.xsl`, which Icecast 2.4+ serves with the CORS header browsers need.
- **Now playing (SHOUTcast)** uses the JSONP `callback` parameter of DNAS v2's `stats` endpoint, so it needs no CORS header.
