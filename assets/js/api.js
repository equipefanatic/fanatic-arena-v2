/* ==========================================================================
   FANATIC ARENA 2.0 — CLIENTE DA API (backend de contas)
   API sempre ativada (backend já está no ar no Vercel).
   Sem a API ligada, o site continua funcionando com dados locais.
   ========================================================================== */
(function () {
  'use strict';

  // API sempre ativada para produção no Vercel
  var enabled = true;

  function call(path, opts) {
    opts = opts || {};
    return fetch(path, {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || 'Falha na comunicação com o servidor');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  window.FANATIC_API = {
    enabled: enabled,
    me: function () { return call('/api/auth/me'); },
    login: function (nick, password) { return call('/api/auth/login', { method: 'POST', body: { nick: nick, password: password } }); },
    register: function (nick, password, aux) { return call('/api/auth/register', { method: 'POST', body: { nick: nick, password: password, aux: aux } }); },
    logout: function () { return call('/api/auth/logout', { method: 'POST' }); },
    recover: function (nick, code, newPassword) { return call('/api/auth/recover', { method: 'POST', body: { nick: nick, code: code, newPassword: newPassword } }); },
    getState: function () { return call('/api/state'); },
    putState: function (data) { return call('/api/state', { method: 'PUT', body: { data: data } }); },
    heartbeat: function () { return call('/api/state', { method: 'PUT', body: { heartbeat: true } }); },
    players: function () { return call('/api/players'); },
    auxMembers: function () { return call('/api/auxiliar/members'); },
    auxSend: function (nick, fg, spins) { return call('/api/auxiliar/members', { method: 'POST', body: { nick: nick, fg: fg, spins: spins } }); },
    changePassword: function (nick, newPassword) { return call('/api/auth/password', { method: 'POST', body: { nick: nick, newPassword: newPassword } }); },
    renamePlayer: function (nick, newNick) { return call('/api/site', { method: 'POST', body: { action: 'rename-player', nick: nick, newNick: newNick } }); },
    analyzePrint: function (image, known) { return call('/api/print/analyze', { method: 'POST', body: { image: image, known: known || [] } }); },
    forgetPrint: function (sig) { return call('/api/print/forget', { method: 'POST', body: { sig: sig } }); }
  };
})();
