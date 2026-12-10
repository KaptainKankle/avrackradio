// A fake Google Cast sender library, served in place of gstatic's cast_sender.js.
// window.__fake controls it: start/resume/end sessions, set the device's player state,
// and count what the page asked for (loads, stops).
(function () {
  var listeners = {}, rpListeners = {};
  var F = {}, C = {};
  var fake = window.__fake = { loads: 0, stops: 0, session: null, castState: 'NOT_CONNECTED', log: [] };
  function emit(type, ev) { (listeners[type] || []).forEach(function (f) { f(ev); }); }
  function emitRP(type) { (rpListeners[type] || []).forEach(function (f) { f({ type: type }); }); }
  function makeSession() {
    var ms = null;
    return {
      getCastDevice: function () { return { friendlyName: 'Fake TV' }; },
      getMediaSession: function () { return ms; },
      loadMedia: function (req) {
        fake.loads++; fake.log.push('load ' + (req.media && req.media.contentId));
        return new Promise(function (res) {
          setTimeout(function () {
            ms = { playerState: 'PLAYING', stop: function (r, ok) {
              fake.stops++; if (fake.deadHandle) return;     // a stale handle: the command goes nowhere
              ms.playerState = 'IDLE'; fake.remote.playerState = 'IDLE'; emitRP('playerStateChanged'); ok && ok(); } };
            fake.remote.playerState = 'PLAYING'; fake.remote.isMediaLoaded = true;
            res();
            if (!fake.silent) emitRP('playerStateChanged');
          }, 300);
        });
      },
      _setMedia: function (state) { ms = state ? { playerState: state, stop: function (r, ok) { fake.stops++; ms.playerState = 'IDLE'; ok && ok(); } } : null; }
    };
  }
  C.media = {
    DEFAULT_MEDIA_RECEIVER_APP_ID: 'CC1AD845',
    StreamType: { LIVE: 'LIVE' },
    MediaInfo: function (id, type) { this.contentId = id; this.contentType = type; },
    MusicTrackMediaMetadata: function () {},
    LoadRequest: function (mi) { this.media = mi; },
    StopRequest: function () {}
  };
  C.Image = function (u) { this.url = u; };
  C.AutoJoinPolicy = { ORIGIN_SCOPED: 'origin_scoped' };
  C.ErrorCode = { CANCEL: 'cancel' };
  window.chrome = window.chrome || {}; window.chrome.cast = C;

  F.CastContextEventType = { CAST_STATE_CHANGED: 'caststatechanged', SESSION_STATE_CHANGED: 'sessionstatechanged' };
  F.CastState = { NO_DEVICES_AVAILABLE: 'NO_DEVICES_AVAILABLE', NOT_CONNECTED: 'NOT_CONNECTED', CONNECTING: 'CONNECTING', CONNECTED: 'CONNECTED' };
  F.SessionState = { SESSION_STARTED: 'SESSION_STARTED', SESSION_RESUMED: 'SESSION_RESUMED', SESSION_ENDED: 'SESSION_ENDED' };
  F.RemotePlayerEventType = { PLAYER_STATE_CHANGED: 'playerStateChanged', IS_CONNECTED_CHANGED: 'isConnectedChanged' };
  var ctx = {
    setOptions: function (o) { fake.options = o; },
    getCastState: function () { return fake.castState; },
    getCurrentSession: function () { return fake.session; },
    addEventListener: function (t, f) { (listeners[t] = listeners[t] || []).push(f); },
    endCurrentSession: function (stopCasting) { fake.ended = (fake.ended || 0) + 1; fake.log.push('endCurrentSession ' + stopCasting); setTimeout(function () { fake.end(); }, 100); },
    requestSession: function () { fake.log.push('picker opened'); return new Promise(function (res) { fake.pickerResolve = res; }); }
  };
  F.CastContext = { getInstance: function () { return ctx; } };
  F.RemotePlayer = function () { this.playerState = null; this.isConnected = false; this.isMediaLoaded = false; fake.remote = this; };
  F.RemotePlayerController = function () {
    this.addEventListener = function (t, f) { (rpListeners[t] = rpListeners[t] || []).push(f); };
    this.stop = function () { fake.stops++; fake.log.push('remote stop'); };
  };
  window.cast = { framework: F };

  // --- test controls ---
  fake.devicesAppear = function () { fake.castState = 'NOT_CONNECTED'; emit('caststatechanged', {}); };
  fake.userPicksDevice = function () {           // the user picked the TV in the picker
    fake.session = makeSession(); fake.castState = 'CONNECTED';
    emit('caststatechanged', {}); emit('sessionstatechanged', { sessionState: 'SESSION_STARTED', session: fake.session });
    if (fake.pickerResolve) fake.pickerResolve();
  };
  fake.joinRunning = function (state, silent) {   // a cast is already running (another tab started it)
    fake.session = makeSession(); fake.session._setMedia(state); fake.castState = 'CONNECTED';
    fake.remote.playerState = state; fake.remote.isConnected = true; fake.remote.isMediaLoaded = !!state;
    // like Android after a reload: no media session, and the RemotePlayer says IDLE without any media
    if (state === 'NOHANDLE') { fake.session._setMedia(null); fake.remote.playerState = 'IDLE'; fake.remote.isMediaLoaded = false; }   // like Android after a reload
    if (!silent) { emit('caststatechanged', {}); emit('sessionstatechanged', { sessionState: 'SESSION_RESUMED', session: fake.session }); }
  };
  fake.deviceReports = function (state) {         // the TV sends a status update
    var ms = fake.session && fake.session.getMediaSession(); if (ms) ms.playerState = state;
    fake.remote.playerState = state; emitRP('playerStateChanged');
  };
  fake.end = function () {
    fake.session = null; fake.castState = 'NOT_CONNECTED'; fake.remote.playerState = null; fake.remote.isMediaLoaded = false;
    emit('caststatechanged', {}); emit('sessionstatechanged', { sessionState: 'SESSION_ENDED' });
  };
  setTimeout(function () { window.__onGCastApiAvailable && window.__onGCastApiAvailable(true); }, 0);
})();
