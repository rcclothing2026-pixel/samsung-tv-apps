// Opens a service's own TV website full screen. Runs on Chrome 76 (Tizen 6.0), so no newer syntax.
(function () {
  var app = window.APP, msg = document.getElementById('msg'), busy = false;
  try {
    ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaRewind', 'MediaFastForward'].forEach(function (k) {
      try { tizen.tvinputdevice.registerKey(k); } catch (e) {}
    });
  } catch (e) {}
  function exit() { try { tizen.application.getCurrentApplication().exit(); } catch (e) {} }
  function show(text) { msg.textContent = text; }
  function open() {
    if (busy) return;
    busy = true;
    show('در حال اتصال…');
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 15000);
    fetch(app.url, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal }).then(function () {
      clearTimeout(t);
      location.replace(app.url);
    }).catch(function () {
      clearTimeout(t);
      busy = false;
      show('اتصال برقرار نشد. برای تلاش دوباره OK و برای خروج Back را بزنید.');
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.keyCode === 10009) exit();
    else if (e.keyCode === 13) open();
  });
  open();
})();
