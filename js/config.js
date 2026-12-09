/*
 * AvRack Radio — station settings. This is the only file you should need to edit.
 *
 * Streams
 *   Icecast KH on port 15850: mounts /high (256k AAC) and /mobile (64k AAC+).
 *   SHOUTcast DNAS v1.9.8: port 8000 (256k) and 8010 (64k). The stream lives at "/;"
 *   (without the ";" a browser gets the admin page instead of audio).
 *
 * The web player uses Icecast only. Icecast can be put behind https; SHOUTcast v1
 * can't, and an https page can't play an http stream. SHOUTcast is listed under
 * "Listen anywhere" as direct links for people using their own players.
 *
 * player.statusUrl gives "now playing" (Icecast status-json.xsl). If it can't be
 * read, the player reads the title from the stream itself.
 */
window.AVRACK_CONFIG = {
  stationName: "AvRack Radio",
  tagline: "A to Z In Music Genre",
  genres: ["Rock", "Pop", "Alternative", "Mixed"],

  // The web player (Icecast), over https through Caddy on the music PC.
  // Caddy only passes /high, /mobile, /status-json.xsl and /history.json.
  // hls: the same streams as HLS (made by ffmpeg on the music PC), used on Apple devices so
  // AirPlay works with TVs. HLS runs ~15 s behind live; the player then takes titles and
  // covers from the history at the moment being played, so they match what's heard.
  player: {
    statusUrl: "https://stream.avrackradio.com/status-json.xsl",
    streams: {
      high:   { url: "https://stream.avrackradio.com/high",   hls: "https://stream.avrackradio.com/hls/high.m3u8",
                bitrate: "256 kbps", codec: "AAC",  label: "HQ" },
      mobile: { url: "https://stream.avrackradio.com/mobile", hls: "https://stream.avrackradio.com/hls/mobile.m3u8",
                bitrate: "64 kbps",  codec: "AAC+", label: "Data saver" }
    }
  },

  // Direct links for VLC, foobar2000, phones, smart speakers: secure (https) only.
  // Not listed but still running for old bookmarks and the Icecast directory:
  // Icecast http :15850 and SHOUTcast :8000/; and :8010/;.
  directLinks: [
    {
      label: "Icecast",
      streams: [
        { name: "High quality", url: "https://stream.avrackradio.com/high",   bitrate: "256 kbps", codec: "AAC" },
        { name: "Mobile",       url: "https://stream.avrackradio.com/mobile", bitrate: "64 kbps",  codec: "AAC+" }
      ]
    }
  ],

  // Chromecast: the App ID of the AvRack receiver (cast/receiver.html), from the Google Cast
  // SDK Developer Console. Empty = Google's standard receiver (station name and logo only).
  castAppId: "6BF25C5E",

  // Recently played: a JSON list kept by the music server, newest first:
  //   [{ "t": 1765000000, "title": "Artist - Title" }, ...]   (t = unix seconds)
  // Kept by a scheduled task on the music PC (C:\AvRack\update-history.ps1).
  // Set to null and the site lists the songs played while the page is open.
  historyUrl: "https://stream.avrackradio.com/history.json",
  historyCount: 12,

  // Album art, best first, all requested at once:
  //  1. the station's own artwork for the current song (embedded in the music file, exported by
  //     RadioBOSS; coverUrl says which song it belongs to, v is null when the file has none)
  //  2. Apple (iTunes search)  3. Deezer album cover  4. Deezer artist photo  5. the AvRack logo
  artwork: true,
  coverUrl: "https://stream.avrackradio.com/cover.json",

  // How often to refresh "now playing", in seconds.
  nowPlayingInterval: 15,

  // About section. Each string is a paragraph.
  about: [
    "AvRack Radio streams around the clock with one idea: every genre, A to Z. Rock, pop, alternative and everything in between, mixed together so you never know what's next.",
    "Listen right here in your browser, or take the stream into any player you like: VLC, Winamp, your phone or your car."
  ],

  // Contact and socials. Leave a field empty ("") to hide it.
  contact: {
    email: "avrackradio@live.com"
  },
  socials: {
    facebook:  "",
    instagram: "",
    x:         "",
    youtube:   "",
    tiktok:    "",
    discord:   ""
  }
};
