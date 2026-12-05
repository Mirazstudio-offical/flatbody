/**
 * Source of the worker that runs one mod. It is sent as text into an opaque-origin sandbox,
 * so it must stay self-contained plain JavaScript.
 */
export const WORKER_SOURCE = `
'use strict';
(function () {
  var port = null;
  var handlers = {};
  var pending = new Map();
  var seq = 0;
  var files = {};
  var modules = {};

  function send(msg) { port.postMessage(msg); }
  function call(method, args) {
    return new Promise(function (resolve, reject) {
      var id = ++seq;
      pending.set(id, { resolve: resolve, reject: reject });
      send({ t: 'call', id: id, method: method, args: args });
    });
  }
  function report(err) {
    send({ t: 'error', message: String((err && (err.stack || err.message)) || err).slice(0, 600) });
  }
  function emit(name, a, b) {
    var list = handlers[name] || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      try { out.push(Promise.resolve(list[i](a, b)).catch(report)); } catch (e) { report(e); }
    }
    return Promise.all(out);
  }
  function op(name, extra) { return call('op', Object.assign({ op: name }, extra)); }
  function cmd(name) { return function () { return call(name, Array.prototype.slice.call(arguments)); }; }

  function load(path) {
    if (modules[path]) return modules[path].exports;
    if (!(path in files)) throw new Error('Нет файла ' + path);
    var module = { exports: {} };
    modules[path] = module;
    if (/\\.json$/.test(path)) module.exports = JSON.parse(files[path]);
    else new Function('module', 'exports', 'require', 'game', 'console', files[path] + '\\n//# sourceURL=mod/' + path)(module, module.exports, load, game, logger);
    return module.exports;
  }

  function log(level) {
    return function () {
      var text = Array.prototype.map.call(arguments, function (v) {
        try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (e) { return String(v); }
      }).join(' ');
      send({ t: 'log', level: level, message: text.slice(0, 600) });
    };
  }
  var logger = { log: log('info'), info: log('info'), warn: log('warn'), error: log('error'), debug: log('info') };

  var game = {
    state: null,
    mod: null,
    on: function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    get: function (path, depth) { return op('get', { path: path, depth: depth }); },
    keys: function (path) { return op('keys', { path: path }); },
    find: function (path, query) { return op('find', { path: path, query: query }); },
    set: function (path, value) { return op('set', { path: path, value: value }); },
    merge: function (path, value) { return op('merge', { path: path, value: value }); },
    remove: function (path) { return op('delete', { path: path }); },
    push: function (path, value) { return op('push', { path: path, value: value }); },
    splice: function (path, start, count) { return op('splice', { path: path, start: start, count: count }); },
    notify: cmd('notify'),
    teleport: cmd('teleport'),
    setTime: cmd('setTime'),
    setWeather: cmd('setWeather'),
    setTraffic: cmd('setTraffic'),
    spawnVehicle: cmd('spawnVehicle'),
    giveItem: cmd('giveItem'),
    playSound: cmd('playSound'),
    beep: cmd('beep'),
    draw: cmd('draw'),
    ui: { panel: cmd('panel'), remove: cmd('removePanel') },
    storage: { get: cmd('storageGet'), set: cmd('storageSet') },
    file: function (path) { return files[path]; },
    require: load
  };

  function start(msg) {
    files = msg.files;
    game.mod = msg.manifest;
    game.state = msg.state;
    try {
      if (msg.manifest.main) load(msg.manifest.main);
    } catch (e) {
      send({ t: 'fatal', message: String((e && (e.stack || e.message)) || e).slice(0, 600) });
      return;
    }
    send({ t: 'ready' });
    emit('start', game.state);
  }

  function onMessage(ev) {
    var m = ev.data;
    if (m.t === 'init') start(m);
    else if (m.t === 'reply') {
      var p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value);
    } else if (m.t === 'tick') {
      game.state = m.state;
      // Acknowledge at once: the ack only proves the mod is not stuck in an endless loop
      emit('tick', m.dt, m.state);
      send({ t: 'ack' });
    } else if (m.t === 'event') emit(m.name, m.a, m.b);
  }

  self.onunhandledrejection = function (e) { e.preventDefault(); report(e.reason); };
  self.onmessage = function (ev) {
    if (port || !ev.ports[0]) return;
    port = ev.ports[0];
    self.onmessage = null;
    port.onmessage = onMessage;
    send({ t: 'booted' });
  };
})();
`;
