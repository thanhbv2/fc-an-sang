// data-loader.js — nạp dữ liệu từ API, fallback về data/*.js tĩnh nếu API lỗi.
// window.loadData(onReady, onMode) → onReady() gọi 1 lần khi STANDINGS + MATCHES sẵn sàng.
// onMode('api' | 'static') báo nguồn dữ liệu (tuỳ chọn).
(function () {
  function loadScript(src, cb) {
    var s = document.createElement('script');
    var done = false;
    s.onload = s.onerror = function () { if (!done) { done = true; cb(); }; };
    s.src = src;
    document.head.appendChild(s);
  }

  function loadStatic(onReady) {
    loadScript('data/standings.js', function () {
      loadScript('data/matches.js', onReady);
    });
  }

  function fetchJson(url) {
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  window.loadData = function (onReady, onMode) {
    var standings = null, matches = null, failed = false, applied = false;

    function apply() {
      if (applied) return;
      applied = true;
      window.STANDINGS = standings.map(function (p) {
        return {
          id: p.id, rank: p.rank, name: p.name, slug: p.slug,
          pts: p.pts, g: p.g, w: p.w, l: p.l, d: p.d,
          att: p.att, pen: p.pen, status: p.status
        };
      });
      window.MATCHES = matches;
      if (onMode) onMode('api');
      onReady();
    }

    function fail() {
      if (applied) return;
      if (failed) return;
      failed = true;
      if (onMode) onMode('static');
      loadStatic(onReady);
    }

    fetchJson('/api/standings').then(function (j) {
      if (!j || !j.success || !j.players || !j.players.length) throw new Error('empty standings');
      standings = j.players;
      if (matches) apply();
    }).catch(fail);

    fetchJson('/api/matches').then(function (j) {
      if (!j || !j.success || !Array.isArray(j.matches)) throw new Error('empty matches');
      matches = j.matches;
      if (standings) apply();
    }).catch(fail);
  };
})();
