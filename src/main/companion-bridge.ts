/**
 * The phone's stand-in for the desktop preload bridge (`window.atlas`). Calls go to the computer
 * as POST /rpc and come back as the same result envelopes; app events arrive over one
 * EventSource. Typed arrays travel as base64. Links open in the phone's browser.
 *
 * Plain ES5-ish JavaScript in a string: it runs before the app, in any phone browser.
 */
export const PHONE_BRIDGE = `(function () {
  'use strict';
  function b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(text) {
    var s = atob(text), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function enc(v) {
    if (v instanceof Float32Array) return { $b: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), $t: 'f32' };
    if (v instanceof Uint8Array) return { $b: b64(v), $t: 'u8' };
    if (Array.isArray(v)) return v.map(enc);
    if (v && typeof v === 'object') { var o = {}; for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = enc(v[k]); return o; }
    return v;
  }
  function dec(v) {
    if (Array.isArray(v)) return v.map(dec);
    if (v && typeof v === 'object') {
      if (typeof v.$b === 'string' && (v.$t === 'u8' || v.$t === 'f32')) {
        var bytes = unb64(v.$b);
        return v.$t === 'u8' ? bytes : new Float32Array(bytes.buffer, 0, bytes.byteLength >> 2);
      }
      var o = {}; for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = dec(v[k]); return o;
    }
    return v;
  }
  var offline = { ok: false, error: { code: 'unavailable', message: 'Can\\'t reach Atlas on your computer. Check it is open and on the same Wi-Fi.' } };
  var listeners = {};
  var source = null;
  function connect() {
    if (source) return;
    source = new EventSource('/events');
    source.onerror = function () { /* EventSource reconnects by itself */ };
  }
  function attach(event) {
    connect();
    if (listeners[event]) return;
    listeners[event] = [];
    source.addEventListener(event, function (e) {
      var data;
      try { data = dec(JSON.parse(e.data)); } catch (err) { return; }
      var list = (listeners[event] || []).slice();
      for (var i = 0; i < list.length; i++) { try { list[i](data); } catch (err) { console.error(err); } }
    });
  }
  window.atlas = {
    platform: 'linux',
    phone: true,
    invoke: function (channel, payload) {
      if (channel === 'shell:openExternal' || channel === 'shell:openWeb') {
        var url = payload && payload.url;
        if (typeof url === 'string' && /^https?:/.test(url)) window.open(url, '_blank', 'noopener');
        return Promise.resolve({ ok: true, data: null });
      }
      return fetch('/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ channel: channel, payload: enc(payload) })
      }).then(function (r) { return r.ok ? r.json() : offline; })
        .then(dec)
        .catch(function () { return offline; });
    },
    on: function (event, listener) {
      attach(event);
      listeners[event].push(listener);
      return function () {
        var list = listeners[event] || [];
        var at = list.indexOf(listener);
        if (at >= 0) list.splice(at, 1);
      };
    },
    pathForFile: function () { return ''; }
  };
  document.documentElement.classList.add('atlas-phone');
})();
`
