// Weather and prayer times for Iranian cities on Samsung TVs. Runs on Chrome 76 (Tizen 6.0), so no newer syntax (no ?. or ??).
// Weather: open-meteo.com (CC BY 4.0). Prayer times: aladhan.com, Institute of Geophysics, University of Tehran (method 7).
(function () {
  var CITIES = [['تهران', 35.69, 51.39], ['مشهد', 36.30, 59.61], ['اصفهان', 32.65, 51.67], ['شیراز', 29.59, 52.58], ['تبریز', 38.07, 46.30], ['کرج', 35.84, 50.94],
    ['قم', 34.64, 50.88], ['اهواز', 31.32, 48.67], ['رشت', 37.28, 49.58], ['ساری', 36.57, 53.06], ['کرمانشاه', 34.31, 47.07], ['ارومیه', 37.55, 45.08],
    ['یزد', 31.90, 54.36], ['کرمان', 30.28, 57.08], ['همدان', 34.80, 48.52], ['بندرعباس', 27.18, 56.27], ['زاهدان', 29.50, 60.86], ['کیش', 26.56, 54.02]];
  var TIMES = [['Fajr', 'اذان صبح'], ['Sunrise', 'طلوع آفتاب'], ['Dhuhr', 'اذان ظهر'], ['Sunset', 'غروب آفتاب'], ['Maghrib', 'اذان مغرب'], ['Midnight', 'نیمه‌شب شرعی']];
  var $ = function (id) { return document.getElementById(id); };
  var at = 0, ticket = 0, wait, loadedAt = 0, loadedDay = '', failed = false, times = null;

  // ---- pictures
  var SUN = '<circle cx="50" cy="50" r="19" fill="#f3c44d"/><path d="M50 12v10M50 78v10M12 50h10M78 50h10M23 23l7 7M70 70l7 7M77 23l-7 7M30 70l-7 7" stroke="#f3c44d" stroke-width="6" stroke-linecap="round"/>';
  var CLOUD = '<path d="M30 70a16 16 0 0 1 1-32 22 22 0 0 1 42 4 14 14 0 0 1 0 28z" fill="#c9d6e3"/>';
  var up = function (s) { return '<g transform="translate(0 -12)">' + s + '</g>'; };
  var PIC = {
    clear: SUN, part: '<g transform="translate(24 -4) scale(.72)">' + SUN + '</g>' + CLOUD, cloud: CLOUD,
    fog: up(CLOUD) + '<path d="M22 72h56M30 86h40" stroke="#8ea3b8" stroke-width="6" stroke-linecap="round"/>',
    rain: up(CLOUD) + '<path d="M34 68l-6 16M52 68l-6 16M70 68l-6 16" stroke="#5fb0f0" stroke-width="6" stroke-linecap="round"/>',
    snow: up(CLOUD) + '<path d="M32 72h.1M50 72h.1M68 72h.1M41 86h.1M59 86h.1" stroke="#fff" stroke-width="10" stroke-linecap="round"/>',
    storm: up(CLOUD) + '<path d="M54 60 42 78h12l-6 16" fill="none" stroke="#f3c44d" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>'
  };
  function sky(c) {   // WMO weather codes
    if (c === 0) return ['clear', 'صاف']; if (c <= 2) return ['part', 'کمی ابری']; if (c === 3) return ['cloud', 'ابری']; if (c <= 48) return ['fog', 'مه'];
    if (c === 56 || c === 57 || c === 66 || c === 67) return ['rain', 'باران یخ‌زده']; if (c <= 57) return ['rain', 'نم‌نم باران']; if (c <= 67) return ['rain', 'باران']; if (c <= 77) return ['snow', 'برف']; if (c <= 82) return ['rain', 'رگبار باران'];
    if (c <= 86) return ['snow', 'رگبار برف']; return ['storm', 'رعد و برق'];
  }
  function draw(c) { return '<svg viewBox="0 0 100 100">' + PIC[sky(c)[0]] + '</svg>'; }

  // ---- text
  function fa(text) { return String(text).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
  // A Persian zero is only a dot, unreadable next to a degree sign, so zero is written out.
  function deg(n) { n = Math.round(n); if (!n) return 'صفر'; return '<span class="ltr">' + (n < 0 ? '−' : '') + fa(Math.abs(n)) + '°</span>'; }
  function tehran() { return new Date(Date.now() + 210 * 60000); }   // fixed offset: old TVs still think Iran has summer time
  function day(date, options) { options.timeZone = 'UTC'; return new Intl.DateTimeFormat('fa-IR-u-ca-persian', options).format(date); }
  function get(url) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 15000);
    return fetch(url, { signal: ctl.signal, cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }

  // ---- data
  function weather(w) {
    var c = w.current, d = w.daily;
    $('pic').innerHTML = draw(c.weather_code); $('temp').innerHTML = deg(c.temperature_2m); $('sky').textContent = sky(c.weather_code)[1];
    $('more').innerHTML = 'احساس واقعی ' + deg(c.apparent_temperature) + '، رطوبت ' + fa(Math.round(c.relative_humidity_2m)) + '٪، باد ' + fa(Math.round(c.wind_speed_10m)) + ' کیلومتر بر ساعت';
    $('days').innerHTML = d.time.map(function (t, i) {
      var rain = d.precipitation_probability_max[i];
      return '<div>' + (i ? day(new Date(t + 'T00:00:00Z'), { weekday: 'long' }) : 'امروز') + '<i>' + draw(d.weather_code[i]) + '</i>' + deg(d.temperature_2m_max[i]) + ' / ' + deg(d.temperature_2m_min[i])
        + '<br><small>' + (rain === null ? '' : 'بارش ' + fa(Math.round(rain)) + '٪') + '</small></div>';
    }).join('');
  }
  function prayer() {
    if (!times) { $('times').textContent = ''; return; }
    var now = tehran().toISOString().slice(11, 16), time = function (t) { return times[t[0]].slice(0, 5); }, next;
    var midnight = TIMES.filter(function (t) { return t[0] === 'Midnight'; })[0], late = time(midnight) < '12:00';   // midnight can fall after 00:00
    if (late && now < time(midnight)) next = midnight;
    else next = TIMES.filter(function (t) { return time(t) > now; })[0] || (late ? midnight : TIMES[0]);   // after midnight: tomorrow's first
    $('times').innerHTML = TIMES.map(function (t) {
      var clock = time(t);
      return '<div' + (t === next ? ' class="next"' : '') + '>' + t[1] + '<b>' + fa(clock) + '</b></div>';
    }).join('');
  }
  function load() {
    var c = CITIES[at], mine = ++ticket, now = tehran().toISOString().slice(0, 10), place = 'latitude=' + c[1] + '&longitude=' + c[2], bad = 0;
    var fail = function (e) { console.error('load failed: ' + e); bad++; };
    $('state').textContent = 'در حال دریافت…';
    Promise.all([
      get('https://api.open-meteo.com/v1/forecast?' + place + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTehran&forecast_days=6').then(function (w) { if (mine === ticket) weather(w); }).catch(fail),
      get('https://api.aladhan.com/v1/timings/' + now.split('-').reverse().join('-') + '?' + place + '&method=7&midnightMode=1&timezonestring=Asia%2FTehran').then(function (a) { if (mine === ticket) { times = a.data.timings; prayer(); } }).catch(fail)
    ]).then(function () {
      if (mine !== ticket) return;
      loadedAt = Date.now(); failed = bad > 0; if (!bad) loadedDay = now;
      $('state').textContent = bad ? 'دریافت بخشی از اطلاعات ممکن نشد. برای تلاش دوباره OK را بزنید.' : 'به‌روز شده در ' + fa(tehran().toISOString().slice(11, 16)) + ' · هوا: Open-Meteo · اوقات شرعی: AlAdhan';
    });
  }
  function show(i) {
    at = (i + CITIES.length) % CITIES.length; ticket++; times = null;
    $('city').textContent = CITIES[at][0]; ['pic', 'temp', 'sky', 'more', 'days', 'times'].forEach(function (id) { $(id).textContent = ''; });
    try { localStorage.setItem('city', CITIES[at][0]); } catch (e) {}
    $('state').textContent = 'در حال دریافت…'; clearTimeout(wait); wait = setTimeout(load, 350);   // skip cities that are only passed by
  }
  function tick() {
    var t = tehran();   // piece by piece: old TVs put them in the wrong order
    $('date').textContent = day(t, { weekday: 'long' }) + ' ' + day(t, { day: 'numeric' }) + ' ' + day(t, { month: 'long' }) + '، ' + fa(t.toISOString().slice(11, 16));
    if (t.getUTCSeconds() === 0) prayer();
    if (loadedAt && (Date.now() - loadedAt > 900000 || ((failed || loadedDay !== t.toISOString().slice(0, 10)) && Date.now() - loadedAt > 60000))) { loadedAt = Date.now(); load(); }
  }

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (k === 10009 || k === 27) { try { tizen.application.getCurrentApplication().exit(); } catch (x) {} }
    else if (k === 37) show(at + 1);          // right-to-left: left arrow goes on
    else if (k === 39) show(at - 1);
    else if (k === 13 && !e.repeat) load();
  });
  var saved; try { saved = localStorage.getItem('city'); } catch (e) {}
  CITIES.forEach(function (c, i) { if (c[0] === saved) at = i; });
  show(at); tick(); setInterval(tick, 1000);
})();
