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
  tagline: "A to Z in music genre",
  genres: ["Rock", "Pop", "Alternative", "Mixed"],

  // The web player (Icecast), over https through Caddy on the music PC.
  // Caddy only passes /high, /mobile, /status-json.xsl and /history.json.
  player: {
    statusUrl: "https://stream.avrackradio.com/status-json.xsl",
    streams: {
      high:   { url: "https://stream.avrackradio.com/high",   bitrate: "256 kbps", codec: "AAC",  label: "HQ" },
      mobile: { url: "https://stream.avrackradio.com/mobile", bitrate: "64 kbps",  codec: "AAC+", label: "Data saver" }
    }
  },

  // Direct links for VLC, Winamp, phones, cars. http is fine for these.
  directLinks: [
    {
      label: "Icecast",
      streams: [
        { name: "High quality", url: "http://stream.avrackradio.com:15850/high",   bitrate: "256 kbps", codec: "AAC" },
        { name: "Mobile",       url: "http://stream.avrackradio.com:15850/mobile", bitrate: "64 kbps",  codec: "AAC+" }
      ]
    },
    {
      label: "SHOUTcast",
      streams: [
        { name: "High quality", url: "http://stream.avrackradio.com:8000/;", bitrate: "256 kbps", codec: "AAC" },
        { name: "Mobile",       url: "http://stream.avrackradio.com:8010/;", bitrate: "64 kbps",  codec: "AAC+" }
      ]
    }
  ],

  // Recently played: a JSON list kept by the music server, newest first:
  //   [{ "t": 1765000000, "title": "Artist - Title" }, ...]   (t = unix seconds)
  // Kept by a scheduled task on the music PC (C:\AvRack\update-history.ps1).
  // Set to null and the site lists the songs played while the page is open.
  historyUrl: "https://stream.avrackradio.com/history.json",
  historyCount: 12,

  // Look up album art for each song (Apple's free iTunes search, no key needed).
  artwork: true,

  // How often to refresh "now playing", in seconds.
  nowPlayingInterval: 15,

  // About section. Each string is a paragraph.
  about: [
    "AvRack Radio streams around the clock with one idea: every genre, A to Z. Rock, pop, alternative and everything in between, mixed together so you never know what's next.",
    "Listen right here in your browser, or take the stream into any player you like: VLC, Winamp, your phone or your car."
  ],

  // Contact and socials. Leave a field empty ("") to hide it.
  contact: {
    email: ""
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
