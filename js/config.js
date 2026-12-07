/*
 * AvRack Radio — station settings.
 *
 * This is the only file you should need to edit to change stream addresses.
 * Every URL below is a full address a player can open directly
 * (scheme://host:port/mount).
 *
 * Icecast mounts /high and /mobile are confirmed.
 * Icecast server: stream.avrackradio.com:15850.
 * TODO: confirm the SHOUTcast port and stream ids.
 */
window.AVRACK_CONFIG = {
  stationName: "AvRack Radio",
  tagline: "A to Z in music genre",

  // Which server the web player tries first: "icecast" or "shoutcast".
  // If it can't connect, the player falls back to the other one.
  preferredServer: "icecast",

  servers: {
    icecast: {
      label: "Icecast",
      // Icecast's built-in status page. Used to show the current song.
      statusUrl: "http://stream.avrackradio.com:15850/status-json.xsl",
      streams: {
        high:   { url: "http://stream.avrackradio.com:15850/high",   bitrate: "256 kbps", codec: "AAC" },
        mobile: { url: "http://stream.avrackradio.com:15850/mobile", bitrate: "64 kbps",  codec: "AAC+" }
      }
    },
    shoutcast: {
      label: "SHOUTcast",
      // SHOUTcast DNAS v2 stats (JSON). Used to show the current song.
      // Use the stream id (sid) of the 256k stream.
      statusUrl: "http://avrack.servemp3.com:8010/stats?sid=1&json=1",
      streams: {
        high:   { url: "http://avrack.servemp3.com:8010/stream/1/", bitrate: "256 kbps", codec: "AAC" },
        mobile: { url: "http://avrack.servemp3.com:8010/stream/2/", bitrate: "64 kbps",  codec: "AAC+" }
      }
    }
  },

  // How often to refresh "now playing", in seconds.
  nowPlayingInterval: 15
};
