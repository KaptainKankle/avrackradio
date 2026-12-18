/*
 * AvRack Radio — station settings. This is the only file you should need to edit.
 *
 * Streams (Icecast, over https): /high (256k AAC) and /mobile (64k AAC+).
 * An https page can only play https streams.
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
    "AvRack Radio has been on the air for more than two decades, since the early 2000s. It started small, a SHOUTcast stream on a home server running Winamp, and has grown far beyond those humble beginnings: it climbed its way to the top of the web radio scene, and thousands of listeners have been tuning in ever since.",
    "Here at AvRack, we strive to be diverse in the music we play, and the way we play it. We cover all decades, all genres, all music, whether it be rock, country, folk, metal, new age, hip-hop, rap, reggae, classical, jazz, blues, funk, punk, alternative and everything in between. A to Z, mixed together so you never know what's next.",
    "Today the station streams full, crisp, high definition audio in 256k AAC, plus a lighter 64k Data saver stream for when you're in the mountains or on a long, dark highway in the middle of nowhere, where mobile data is limited. Listen right here in your browser, or take the stream into any player you like: VLC, Winamp, your phone or your car.",
    "So sit back, relax, tune in, and turn up AvRack Radio. We'll keep beaming quality music into people's lives for many years to come."
  ],

  // Station quotes under About, from the old station ID jingles. One is picked at random on each visit.
  // A quote can be [text, who said it]; plain text is credited to AvRack Radio.
  quotes: [
    "If it sounds good, we're playing it!",
    "So what if we rode the short bus? We still know how to rock!",
    "A to Z in Music Genre. Open your ears!",
    ["We have come here to chew bubblegum and kick ass... and we're all out of bubblegum.", "AvRack Radio\nRIP Rowdy Roddy"],
    "Send us an email and let us know what you think at avrackradio@live.com.",
    "Get ready for another long set of commercial-free music!",
    "If your ears aren't bleeding, you need to turn it up!"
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
