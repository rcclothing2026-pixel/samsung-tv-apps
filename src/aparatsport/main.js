// Aparat Sport for Samsung TVs. The service's own website needs a newer browser than Tizen 6.0 (Chrome 76),
// so this reads the same public match list and plays the same streams. No newer syntax here (no ?. or ??).
(function () {
  var SITE = 'https://www.aparatsport.ir/api/fa/', VIDEO = 'https://www.aparat.com/api/v0/videos/';
  var $ = function (id) { return document.getElementById(id); };
  var rows = [], row = 0, video = $('video'), playing = null, ticket = 0, barTimer, noteTimer, slowTimer, loadedAt = 0;

  try {
    ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind', 'MediaFastForward'].forEach(function (k) {
      try { tizen.tvinputdevice.registerKey(k); } catch (e) {}
    });
  } catch (e) {}

  function fa(text) { return String(text).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function note(text, ms) { clearTimeout(noteTimer); $('note').textContent = text || ''; $('note').hidden = !text; if (text && ms) noteTimer = setTimeout(note, ms); }
  function tehran() { return new Date(Date.now() + 210 * 60000).toISOString(); }
  function get(url) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 15000);
    return fetch(url, { signal: ctl.signal, cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }

  // ---- lists
  function load() {
    if (!rows.length) note('در حال دریافت مسابقات…');
    var today = get(SITE + 'v1/sport/sport/get_match_list_data?date=' + tehran().slice(0, 10) + '&device_type=website').catch(function () { return []; });
    return Promise.all([get(SITE + 'v2/home/home/home_data?device_type=website'), today]).then(function (res) {
      var by = {}, live = {};
      var blocks = res[0].data.attributes || res[0].data;   // the service answers in either layout
      blocks.forEach(function (b) { by[b.type] = b.data || []; });
      var on = ((by.live_match || [])[0] || {}).match_detail || [];
      on.forEach(function (m) { live[m.uuid] = true; });
      var match = function (m) { return { uuid: m.uuid, name: m.title, pic: m.thumb_website, tag: live[m.uuid] ? 'در حال پخش' : fa(m.start_time_hour_minute || ''), live: !!live[m.uuid] }; };
      var clip = function (v) { return { uuid: v.uuid, name: v.title, link: v.video_link, pic: (v.posters || {}).aparat_video_medium_poster }; };
      var later = (Array.isArray(res[1]) ? res[1] : []).filter(function (m) { return !live[m.uuid]; });
      render([
        ['در حال پخش', on.map(match)], ['بازی‌های امروز', later.map(match)],
        ['ویدیوهای فوتبال', (by.football_videos || []).map(clip)], ['ویدیوهای سایر ورزش‌ها', (by.other_videos || []).map(clip)]
      ].filter(function (r) { return r[1].length; }));
      loadedAt = Date.now(); note();
    }).catch(function (e) { console.error('load failed: ' + (e && e.stack || e)); if (!rows.length) note('اتصال برقرار نشد. برای تلاش دوباره OK را بزنید.'); });
  }
  function render(list) {
    var main = $('rows'); main.textContent = ''; row = 0;
    rows = list.map(function (r) {
      var sec = el('section'), line = el('div', 'line'); sec.appendChild(el('h2', '', r[0])); sec.appendChild(line); main.appendChild(sec);
      return { col: 0, line: line, cards: r[1].map(function (item) {
        var c = el('div', 'card'), pic = el('div', 'pic');
        if (item.tag) pic.appendChild(el('span', item.live ? 'tag live' : 'tag', item.tag));
        c.appendChild(pic); c.appendChild(el('div', 'name', item.name)); line.appendChild(c);
        return { item: item, el: c, pic: pic };
      }) };
    });
    focus();
  }
  function focus() {
    var old = document.querySelector('.on'); if (old) old.classList.remove('on');
    var r = rows[row]; if (!r) return;
    r.cards[r.col].el.classList.add('on');
    r.line.style.transform = 'translateX(' + Math.max(0, r.col - 2) * 432 + 'px)';
    $('rows').style.transform = 'translateY(' + -row * 420 + 'px)';
    rows.forEach(function (x, i) {            // only fetch pictures that are on screen or about to be
      if (Math.abs(i - row) < 3) x.cards.slice(0, x.col + 6).forEach(function (c) {
        if (c.item.pic && !c.done) { c.done = true; c.pic.style.backgroundImage = 'url("' + c.item.pic.replace(/"/g, '%22') + '")'; }
      });
    });
  }

  // ---- player
  function choose() {
    var r = rows[row]; if (!r) return load();
    var item = r.cards[r.col].item, mine = ++ticket;
    note('در حال آماده‌سازی پخش…');
    var source = item.link ? replay(item.link) : get(SITE + 'v1/sport/sport/get_match_with_uuid?uuid=' + item.uuid + '&prerender=false&device_type=website').then(function (m) {
      if (m.m3u8) return live(m.m3u8);
      if (m.video_link) return replay(m.video_link);
      return { wait: m.live_status === 'before_live' ? 'این مسابقه هنوز شروع نشده است. زمان شروع: ' + fa(m.start_time) : 'ویدیوی این مسابقه هنوز منتشر نشده است.' };
    });
    source.then(function (s) {
      if (mine !== ticket) return;
      if (s.wait) return note(s.wait, 5000);
      play(item.name, s);
    }).catch(function () { if (mine === ticket) note('پخش ممکن نشد. دوباره تلاش کنید.', 5000); });
  }
  function replay(link) {
    return get(VIDEO + link.split('/v/')[1].split(/[/?]/)[0] + '?watchtype=embed&pr=1&mf=1&referer=embed').then(function (j) {
      var files = (j.data.file_link_all || []).filter(function (f) { return parseInt(f.profile, 10) <= 1080; }).reverse();
      return { urls: files.map(function (f) { return f.urls[0]; }).concat(j.data.hls_link || []) };
    });
  }
  // The TV cannot open the live master list itself, so pick a quality from it, best first.
  function live(master) {
    return fetch(master, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (text) {
      var found = [], re = /BANDWIDTH=(\d+)[^\n]*\n(http\S+)/g, m;
      while ((m = re.exec(text))) found.push({ rate: +m[1], url: m[2] });
      found.sort(function (a, b) { return b.rate - a.rate; });
      return { live: true, urls: found.map(function (f) { return f.url; }).concat(master) };
    });
  }
  function play(name, s) {
    playing = s; $('title').textContent = name; $('player').hidden = false; $('fill').style.width = s.live ? '100%' : '0';
    open(); bar();
  }
  function open(at) {
    clearTimeout(slowTimer); video.src = playing.urls.shift(); start();
    if (at) video.addEventListener('loadedmetadata', function go() { video.removeEventListener('loadedmetadata', go); video.currentTime = at; });
  }
  function start() { var p = video.play(); if (p) p.catch(function () {}); }
  function stop() {
    ticket++; playing = null; clearTimeout(slowTimer); note(); $('player').hidden = true; video.pause(); video.removeAttribute('src'); video.load();
    if (Date.now() - loadedAt > 300000) load();
  }
  function clock(t) { t = Math.floor(t || 0); var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return fa((h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s); }
  function progress() {
    if (!playing) return;
    if (playing.live) { $('time').textContent = video.paused ? 'مکث' : 'پخش زنده'; return; }
    $('fill').style.width = (video.duration ? video.currentTime / video.duration * 100 : 0) + '%';
    $('time').textContent = clock(video.currentTime) + ' / ' + clock(video.duration) + (video.paused ? ' (مکث)' : '');
  }
  function bar() { progress(); $('bar').className = ''; clearTimeout(barTimer); barTimer = setTimeout(function () { if (!video.paused) $('bar').className = 'off'; }, 5000); }
  function toggle(on) { if (on) start(); else video.pause(); bar(); }
  function seek(by) { if (playing.live || !video.duration) return bar(); video.currentTime = Math.max(0, Math.min(video.duration - 5, video.currentTime + by)); bar(); }
  video.addEventListener('timeupdate', progress);
  video.addEventListener('waiting', function () {
    if (!playing) return;
    note('در حال بارگذاری…'); clearTimeout(slowTimer);
    slowTimer = setTimeout(function () { if (playing && playing.urls.length > 1) open(playing.live ? 0 : video.currentTime); }, 10000);   // too slow: one quality lower
  });
  video.addEventListener('playing', function () { clearTimeout(slowTimer); note(); bar(); });
  video.addEventListener('ended', stop);
  video.addEventListener('error', function () {
    if (!playing || !video.getAttribute('src')) return;
    if (playing.urls.length) return open(playing.live ? 0 : video.currentTime);
    stop(); note('پخش قطع شد. برای تلاش دوباره OK را بزنید.', 6000);
  });

  // ---- remote
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, r = rows[row];
    if ([37, 38, 39, 40, 13].indexOf(k) >= 0) e.preventDefault();
    if (playing) {
      if (k === 10009 || k === 413 || k === 27) stop();
      else if (k === 13 || k === 10252) toggle(video.paused);
      else if (k === 415) toggle(true); else if (k === 19) toggle(false);
      else if (k === 39 || k === 417) seek(30); else if (k === 37 || k === 412) seek(-30);
      else bar();
      return;
    }
    if (k === 10009 || k === 27) {
      if (!$('note').hidden && rows.length) { ticket++; return note(); }
      try { tizen.application.getCurrentApplication().exit(); } catch (x) {}
    } else if (k === 13) choose();
    else if (!r) return;
    else if (k === 37) r.col = Math.min(r.cards.length - 1, r.col + 1);   // right-to-left: left arrow goes on
    else if (k === 39) r.col = Math.max(0, r.col - 1);
    else if (k === 40) row = Math.min(rows.length - 1, row + 1);
    else if (k === 38) row = Math.max(0, row - 1);
    if (k >= 37 && k <= 40) focus();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (playing) stop(); } else if (Date.now() - loadedAt > 300000) load();
  });
  setInterval(function () { $('now').textContent = fa(tehran().slice(11, 16)) + ' به وقت تهران'; }, 1000);
  load();
})();
