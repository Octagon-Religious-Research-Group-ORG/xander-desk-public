/* X.A.N.D.E.R.'s Feedback & love page: sign in with a one-time email link, then write and follow tickets.
   It talks only to X.A.N.D.E.R.'s web desk, the address in the page's data-api (the page's Content-Security-Policy
   allows no other). No cookies: the sign-in stays in this browser's own storage for up to 7 days, until "Sign out".
   Every text that comes back from the desk is escaped before it is shown. Loaded in <head>, so the page knows at once
   that a script runs (the "js" class) and never shows the no-script note to someone who has JavaScript.
   A sign-in link waits for a press of "Continue", so an email scanner that opens links can't use it up first. Inside
   another site's frame the page doesn't start at all. Any call that gets no answer in 20 seconds gives up politely. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');

  var KEY = 'xander-web-session';
  var WHO = KEY + '-who';
  var STATUS = { 'new': 'Sent', claimed: 'Seen by the team', 'in-progress': 'In progress', resolved: 'Resolved' };

  function stored(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function store(k, v) {
    try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch (e) { /* private mode */ }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // A little Markdown, after escaping: **bold**, [words](https://…), <https://…>, and "- " lists.
  function inline(s) {
    return s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>')
      .replace(/&lt;(https?:\/\/\S+?)&gt;/g, '<a href="$1" rel="noopener noreferrer">$1</a>');
  }
  function md(text) {
    var out = [], list = false;
    esc(text).split(/\r?\n/).forEach(function (line) {
      var item = /^\s*[-*] (.*)$/.exec(line);
      if (item) {
        if (!list) { out.push('<ul>'); list = true; }
        out.push('<li>' + inline(item[1]) + '</li>');
        return;
      }
      if (list) { out.push('</ul>'); list = false; }
      if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    });
    if (list) out.push('</ul>');
    return out.join('');
  }

  function start() {
    var root = document.querySelector('[data-api]');
    if (!root) return;
    var API = root.getAttribute('data-api');
    var CONTACT = root.getAttribute('data-contact');
    var SORRY = "Something went wrong on X.A.N.D.E.R.'s side. Please try again in a minute, or write to " + CONTACT + '.';
    var CRISIS = 'This was not sent to the team. What you wrote sounds like you may be going through something very hard, so here are people who can help right now.';
    var $ = function (s) { return root.querySelector(s); };
    var desks = [];

    // Shown inside another site's frame, the page could be dressed up to trick a press: it offers its own tab instead.
    if (window.top !== window.self) {
      var wait = $('#fb-wait');
      var own = document.createElement('a');
      own.href = window.location.href.split('#')[0];
      own.target = '_blank';
      own.rel = 'noopener noreferrer';
      own.textContent = 'Open Feedback & love in its own tab';
      wait.textContent = '';
      wait.appendChild(own);
      return;
    }

    // A sign-in link carries its one-time token after the #, which never reaches any server. Take it out of the
    // address bar at once, so it isn't left in the history or shared by accident.
    var hash = new URLSearchParams(window.location.hash.slice(1));
    var token = hash.get('login');
    var deskPre = (hash.get('desk') || '').replace(/[^a-z]/g, '');
    if (token) window.history.replaceState(null, '', window.location.pathname + window.location.search + (deskPre ? '#desk=' + deskPre : ''));

    function show(step) {
      root.querySelectorAll('.fb-step').forEach(function (el) { el.classList.toggle('on', el.id === 'fb-' + step); });
    }
    function msg(form, text, bad) {
      var m = form.querySelector('.form-msg');
      m.textContent = text || '';
      m.className = 'form-msg' + (bad ? ' bad' : '');
    }
    function call(body, signed) {
      var headers = { 'content-type': 'application/json' };
      var session = stored(KEY);
      if (signed && session) headers.authorization = 'Bearer ' + session;
      // No answer in 20 seconds (sending the email can take a few): give up, with the same plain apology.
      var ctl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : 0;
      return fetch(API, {
        method: 'POST', headers: headers, body: JSON.stringify(body), credentials: 'omit', cache: 'no-store',
        referrerPolicy: 'no-referrer', signal: ctl ? ctl.signal : undefined,
      }).then(function (r) {
        return r.json().then(null, function () { return null; }).then(function (j) {
          clearTimeout(timer);
          if (r.ok && j) return j;
          // The desk's own words for a mistake on this side (a bad address, an expired link, too many tries); a plain
          // apology for anything on the desk's side, with ORG's address.
          var e = new Error(r.status >= 500 || !j || !j.error ? SORRY : j.error);
          e.status = r.ok ? 0 : r.status;
          throw e;
        });
      }, function () {
        clearTimeout(timer);
        var e = new Error(SORRY);
        e.status = 0;
        throw e;
      });
    }
    // The desk sends nothing when the words sound like a crisis: it answers with crisis lines instead.
    function crisis(text) {
      var c = $('#fb-crisis');
      c.innerHTML = md(text);
      c.hidden = false;
      c.focus();
    }
    function calm() { $('#fb-crisis').hidden = true; }
    function signedOut(text) {
      store(KEY, null);
      store(WHO, null);
      show('email');
      msg($('#fb-email'), text || '', !!text);
    }

    function renderDesks() {
      var box = $('#fb-desks');
      box.textContent = '';
      var want = desks.some(function (d) { return d.id === deskPre; }) ? deskPre
        : desks.some(function (d) { return d.id === 'feedback'; }) ? 'feedback' : desks[0].id;
      desks.forEach(function (d) {
        var label = document.createElement('label');
        label.className = 'choice';
        var input = document.createElement('input');
        input.type = 'radio';
        input.name = 'desk';
        input.value = d.id;
        input.checked = d.id === want;
        var text = document.createElement('span');
        var name = document.createElement('b');
        name.textContent = d.name;
        var about = document.createElement('small');
        // "Website: problems, ideas…" reads as "Problems, ideas…" under the desk's name
        var said = String(d.description || '').replace(new RegExp('^' + String(d.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\s*'), '');
        about.textContent = said.charAt(0).toUpperCase() + said.slice(1);
        text.appendChild(name);
        text.appendChild(about);
        label.appendChild(input);
        label.appendChild(text);
        box.appendChild(label);
      });
    }

    function tab(name) {
      root.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === name)); });
      root.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== name; });
      if (name === 'mine') load();
    }

    function signedIn() {
      $('#fb-who').textContent = stored(WHO) || 'you';
      show('desk');
      tab('write');
    }

    function load() {
      var list = $('#fb-list');
      list.innerHTML = '<p class="note">Loading your tickets…</p>';
      call({ action: 'mine' }, true).then(function (j) {
        var tickets = j.tickets || [];
        if (!tickets.length) {
          list.innerHTML = '<div class="card"><p class="note">No tickets yet. Write one under <strong>Write</strong>.</p></div>';
          return;
        }
        list.innerHTML = tickets.map(function (t) {
          var team = (t.desk ? t.desk + ' team' : 'ORG');
          var thread = (t.messages || []).length
            ? t.messages.map(function (m) {
              var you = m.from === 'you';
              return '<div class="msg ' + (you ? 'you' : 'team') + '"><span class="from">' + esc(you ? 'You' : team) + '</span>' + md(m.text) + '</div>';
            }).join('')
            : '<p class="note">No replies yet. The team has your ticket.</p>';
          return '<details class="card ticket"><summary><span class="tid">' + esc(t.id) + '</span><b>' + esc(t.title) + '</b>' +
            '<span class="st st-' + esc(t.status) + '">' + esc(STATUS[t.status] || t.status) + '</span>' +
            '<span class="when">' + esc(new Date(t.updated).toLocaleDateString()) + '</span></summary>' +
            '<div class="thread">' + thread + '</div>' +
            '<form class="reply-form" data-id="' + esc(t.id) + '" novalidate><label class="field"><span>Your reply</span>' +
            '<textarea rows="3" maxlength="4000" required></textarea></label><button class="btn btn-ghost" type="submit">Reply</button>' +
            '<p class="form-msg" role="status"></p></form></details>';
        }).join('');
        list.querySelectorAll('.reply-form').forEach(function (f) {
          f.addEventListener('submit', function (e) {
            e.preventDefault();
            var ta = f.querySelector('textarea');
            if (!ta.value.trim()) { msg(f, 'Please write a reply first.', true); return; }
            f.querySelector('button').disabled = true;
            msg(f, 'Sending…');
            call({ action: 'reply', id: f.getAttribute('data-id'), text: ta.value }, true)
              .then(function (j) {
                if (j.crisis) {
                  f.querySelector('button').disabled = false;
                  msg(f, CRISIS, true);
                  crisis(j.crisis);
                  return;
                }
                calm();
                load();
              })
              .catch(function (x) {
                f.querySelector('button').disabled = false;
                if (x.status === 401) signedOut('Please sign in again.');
                else msg(f, x.message, true);
              });
          });
        });
      }).catch(function (x) {
        if (x.status === 401) { signedOut('Please sign in again.'); return; }
        list.innerHTML = '<p class="form-msg bad">' + esc(x.message) + '</p>';
      });
    }

    root.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { tab(b.getAttribute('data-tab')); });
    });
    $('[data-restart]').addEventListener('click', function () { show('email'); $('#fb-email input[name=email]').focus(); });
    $('#fb-out').addEventListener('click', function () { signedOut(''); });

    $('#fb-email').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, email = f.email.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) { msg(f, 'Please enter a whole email address.', true); return; }
      msg(f, 'Sending…');
      call({ action: 'request', email: email, desk: deskPre }).then(function () {
        f.email.value = '';
        msg(f, '');
        show('sent');
      }).catch(function (x) { msg(f, x.message, true); });
    });

    $('#fb-write').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var desk = f.querySelector('input[name=desk]:checked');
      if (!desk) { msg(f, 'Please choose where it should go.', true); return; }
      if (!f.subject.value.trim() || !f.details.value.trim()) { msg(f, 'Please add a subject and a few words.', true); return; }
      var button = f.querySelector('button[type=submit]');
      button.disabled = true;
      msg(f, 'Sending…');
      call({
        action: 'open', desk: desk.value, type: f.querySelector('input[name=type]:checked').value,
        subject: f.subject.value, details: f.details.value, urgency: f.urgency.value,
      }, true).then(function (j) {
        button.disabled = false;
        if (j.crisis) {
          msg(f, CRISIS, true);
          crisis(j.crisis);
          return;
        }
        calm();
        var name = desk.parentNode.querySelector('b').textContent;
        // GitHub's search, which My tickets reads, can take a minute to list a new ticket.
        msg(f, 'Thank you. ' + j.id + ' is with ORG\'s ' + name + ' team. Within a minute or so it shows under My tickets, where replies will appear.');
        f.subject.value = '';
        f.details.value = '';
        f.urgency.value = '';
      }).catch(function (x) {
        button.disabled = false;
        // A sign-in lasts 7 days. Stay on the form, so what was written can be copied before signing in again.
        if (x.status === 401) msg(f, 'Your sign-in has ended. Copy what you wrote, then Sign out and sign in again.', true);
        else msg(f, x.message, true);
      });
    });

    call({ action: 'config' }).then(function (cfg) {
      desks = (cfg.desks || []).filter(function (d) { return d && d.id && d.name; });
      // This is the Feedback & love page, so that desk comes first; the rest keep the desk's own order.
      desks.sort(function (a, b) { return (b.id === 'feedback') - (a.id === 'feedback'); });
      if (!cfg.emailSignIn || !desks.length) { show('off'); return; }
      renderDesks();
      if (token) {
        // The link is used only when a person presses Continue: some email scanners open links, scripts and all.
        var go = $('[data-continue]');
        show('continue');
        go.addEventListener('click', function () {
          go.disabled = true;
          call({ action: 'verify', token: token }).then(function (j) {
            token = null;
            store(KEY, j.session);
            store(WHO, j.who);
            signedIn();
          }).catch(function (x) { signedOut(x.message); });
        });
        go.focus();
        return;
      }
      if (stored(KEY)) signedIn();
      else show('email');
    }).catch(function () { show('off'); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  // A sign-in link opened in a tab that already shows this page only changes the part after the #: start afresh.
  window.addEventListener('hashchange', function () {
    if (/(^#|&)login=/.test(window.location.hash)) window.location.reload();
  });
})();
