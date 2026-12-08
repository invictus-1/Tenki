/* Tenki: animated condition scenes and the WMO weather-code mapping. One classic script, no dependencies. */
(function () {
  var CLOUD = 'M28 66a12 12 0 0 1-1-24 17 17 0 0 1 33-4 14 14 0 0 1 8 28z';
  var KINDS = ['clear-day', 'clear-night', 'partly-day', 'partly-night', 'cloudy', 'fog', 'drizzle', 'rain', 'sleet', 'snow', 'thunder'];
  var THEMES = ['abyss', 'torii', 'fuji', 'cyberpunk', 'synthwave', 'aurora', 'yukiguni', 'ember', 'pixel', 'phosphor', 'daybreak', 'sakura', 'momiji', 'sumi'];

  function g(t, inner) { return '<g transform="' + t + '">' + inner + '</g>'; }
  function sun() {
    var r = '';
    for (var i = 0; i < 8; i++) r += '<line x1="48" y1="16" x2="48" y2="23" transform="rotate(' + i * 45 + ' 48 48)"/>';
    return '<g class="tk-rays">' + r + '</g><circle class="tk-sun" cx="48" cy="48" r="15"/>';
  }
  function moon() {
    return '<path class="tk-moon" d="M54 31A18 18 0 1 0 65 54 14 14 0 0 1 54 31z"/>' +
      '<circle class="tk-star" cx="72" cy="28" r="1.8"/><circle class="tk-star" cx="80" cy="46" r="1.4" style="animation-delay:-.9s"/><circle class="tk-star" cx="24" cy="26" r="1.4" style="animation-delay:-1.7s"/>';
  }
  function cloud(back) { return '<path class="tk-cloud' + (back ? ' tk-cloud--back' : '') + '" d="' + CLOUD + '"/>'; }
  function drops(xs) {
    return xs.map(function (x, i) {
      return '<line class="tk-drop" x1="' + x + '" y1="62" x2="' + (x - 3) + '" y2="70" style="animation-delay:-' + ((i * 0.37) % 1).toFixed(2) + 's"/>';
    }).join('');
  }
  function flakes(xs) {
    return xs.map(function (x, i) {
      return '<circle class="tk-flake" cx="' + x + '" cy="64" r="2.4" style="animation-delay:-' + ((i * 0.7) % 2.6).toFixed(2) + 's"/>';
    }).join('');
  }
  function fog() {
    return [[26, 66, 62], [34, 74, 70], [28, 60, 78]].map(function (l, i) {
      return '<line class="tk-fog" x1="' + l[0] + '" x2="' + l[1] + '" y1="' + l[2] + '" y2="' + l[2] + '" style="animation-delay:-' + i * 1.3 + 's"/>';
    }).join('');
  }
  var UP = 'translate(0 -10)';
  var DRAW = {
    'clear-day': function () { return sun(); },
    'clear-night': function () { return moon(); },
    'partly-day': function () { return g('translate(62 34) scale(.62) translate(-48 -48)', sun()) + g('translate(-4 6)', cloud()); },
    'partly-night': function () { return g('translate(62 34) scale(.62) translate(-48 -48)', moon()) + g('translate(-4 6)', cloud()); },
    'cloudy': function () { return g('translate(22 -6) scale(.78)', cloud(true)) + g('translate(-4 6)', cloud()); },
    'fog': function () { return g('translate(0 -14)', cloud()) + fog(); },
    'drizzle': function () { return g(UP, cloud()) + drops([38, 48, 58]); },
    'rain': function () { return g(UP, cloud()) + drops([32, 40, 48, 56, 64]); },
    'sleet': function () { return g(UP, cloud()) + drops([36, 56]) + flakes([46, 64]); },
    'snow': function () { return g(UP, cloud()) + flakes([34, 44, 54, 64]); },
    'thunder': function () { return g(UP, cloud()) + '<path class="tk-bolt" d="M51 54l-9 14h7l-3 12 12-17h-7l4-9z"/>' + drops([32, 66]); }
  };

  /* scene(kind, {size, label, still}) -> SVG markup. `still` freezes the loop (use it for every scene but the hero). */
  function scene(kind, o) {
    o = o || {};
    var draw = DRAW[kind] || DRAW.cloudy, s = o.size || 96;
    return '<svg class="tk-scene' + (o.still ? ' tk-scene--still' : '') + '" viewBox="0 0 96 96" width="' + s + '" height="' + s + '"' +
      (o.label ? ' role="img" aria-label="' + String(o.label).replace(/[&<"]/g, '') + '"' : ' aria-hidden="true"') + '>' + draw() + '</svg>';
  }

  /* kind(wmoCode, isDay) -> scene kind, for Open-Meteo's `weather_code` and `is_day`. */
  function kind(code, isDay) {
    var d = isDay === false || isDay === 0 ? 'night' : 'day';
    if (code <= 1) return 'clear-' + d;
    if (code === 2) return 'partly-' + d;
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 55) return 'drizzle';
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'thunder';
    return 'cloudy';
  }

  /* mount(root): fills every [data-tk-scene="kind"] under root; data-size, data-still and data-label are optional. */
  function mount(root) {
    var els = (root || document).querySelectorAll('[data-tk-scene]');
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      e.innerHTML = scene(e.getAttribute('data-tk-scene'), { size: +e.getAttribute('data-size') || 96, still: e.hasAttribute('data-still'), label: e.getAttribute('data-label') });
    }
  }

  function setTheme(id) { if (THEMES.indexOf(id) >= 0) document.documentElement.setAttribute('data-theme', id); }

  window.Tenki = { scene: scene, kind: kind, mount: mount, setTheme: setTheme, kinds: KINDS, themes: THEMES };
})();
