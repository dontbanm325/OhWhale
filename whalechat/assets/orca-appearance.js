/* ==========================================================================
   虎鲸 Orca · 外观与动态取色 (orca-appearance)
   Add-on for the default Oh Whale theme. Loaded after qq.js; only creates
   its own DOM/style and only writes --ow-* variables / data-ow-orca-mode
   while html[data-ohwhale-theme="default"] is active.
   No network requests. Wallpaper and appearance preferences stay local.
   ========================================================================== */
(function () {
  'use strict';

  if (window.OhWhaleOrcaAppearance && window.OhWhaleOrcaAppearance.__installed) return;

  var doc = document;
  var docEl = doc.documentElement;
  var STORAGE_KEY = 'ohwhale.orca.appearance.v1';
  var STYLE_ID = 'whale-orca-appearance-style';
  var PANEL_ID = 'ow-orca-settings';
  var ENTRY_ID = 'ow-orca-entry';
  var SETTINGS_VERSION = 1;
  var PERSIST_LIMIT = 1000000;
  var RUNTIME_WALLPAPER_LIMIT = 3500000;

  var TONES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99];
  var ROLE_KEYS = ['primary', 'secondary', 'tertiary', 'neutral', 'neutralVariant'];
  var ROLE_META = {
    primary: { en: 'Primary', zh: '主色' },
    secondary: { en: 'Secondary', zh: '辅色' },
    tertiary: { en: 'Tertiary', zh: '第三色' },
    neutral: { en: 'Neutral', zh: '中性' },
    neutralVariant: { en: 'Neutral Variant', zh: '中性变体' }
  };

  /* Orca preset bases. night = preview tone-80 roles; day = polar daylight. */
  var PRESET_BASES = {
    night: {
      primary: '#A8E8F7',
      secondary: '#BCD5E1',
      tertiary: '#D7BCFF',
      neutral: '#CDDFE8',
      neutralVariant: '#ACC2CC'
    },
    day: {
      primary: '#4D6BFE',
      secondary: '#8FAFCC',
      tertiary: '#9B7BE8',
      neutral: '#7C95AC',
      neutralVariant: '#8AA6BC'
    }
  };

  var ORCA_GRADIENTS = {
    night: 'radial-gradient(120% 70% at 82% 0%, rgba(95, 227, 200, 0.20) 0%, rgba(95, 227, 200, 0) 58%), radial-gradient(90% 60% at 0% 100%, rgba(215, 188, 255, 0.16) 0%, rgba(215, 188, 255, 0) 60%), linear-gradient(166deg, #04131e 0%, #071e2d 48%, #0a2c3f 100%)',
    day: 'radial-gradient(110% 65% at 80% 0%, rgba(77, 107, 254, 0.18) 0%, rgba(77, 107, 254, 0) 60%), radial-gradient(80% 55% at 0% 100%, rgba(168, 232, 247, 0.35) 0%, rgba(168, 232, 247, 0) 60%), linear-gradient(166deg, #f7fcff 0%, #e9f5ff 48%, #dceefb 100%)'
  };

  var FALLBACK_SANS = '"MiSans", "HarmonyOS Sans SC", "PingFang SC", "Noto Sans CJK SC", "Noto Sans SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif';
  var FALLBACK_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Noto Sans Mono", monospace';
  var FONT_OPTIONS = ['MiSans VF', 'MiSans', 'Noto Sans CJK SC', 'Noto Sans SC', 'HarmonyOS Sans SC', 'PingFang SC', 'Microsoft YaHei', 'system-ui', 'sans-serif'];
  var CODE_FONT_OPTIONS = ['DejaVu Sans Mono', 'JetBrains Mono', 'Fira Code', 'Noto Sans Mono CJK SC', 'ui-monospace', 'monospace'];
  var GENERIC_FONTS = {
    'system-ui': 1, 'sans-serif': 1, 'serif': 1, 'monospace': 1, 'cursive': 1, 'fantasy': 1,
    'ui-sans-serif': 1, 'ui-monospace': 1, 'ui-serif': 1, '-apple-system': 1, 'BlinkMacSystemFont': 1
  };

  /* DeepSeek official whale mark (same path as the Orca previews). */
  var WHALE_PATH = 'M22.9168 1.43018C22.6713 1.31018 22.5658 1.53918 22.4223 1.65519C22.3733 1.69269 22.3318 1.74169 22.2903 1.78669C21.9317 2.1697 21.5127 2.42121 20.9657 2.39121C20.1657 2.34621 19.4827 2.59771 18.8787 3.20973C18.7502 2.45521 18.3236 2.0047 17.6746 1.71569C17.3351 1.56568 16.9916 1.41518 16.7536 1.08867C16.5876 0.856163 16.5421 0.597155 16.4591 0.341647C16.4061 0.187643 16.3536 0.0301382 16.1761 0.00363739C15.9836 -0.0263635 15.9081 0.135141 15.8326 0.270145C15.5306 0.822162 15.4136 1.43018 15.4251 2.0462C15.4516 3.43174 16.0366 4.53527 17.1991 5.3203C17.3311 5.4103 17.3651 5.5003 17.3236 5.63181C17.2441 5.90231 17.1501 6.16482 17.0671 6.43533C17.0141 6.60784 16.9351 6.64584 16.7501 6.57033C16.1121 6.30383 15.5611 5.90931 15.074 5.4328C14.2475 4.63328 13.5 3.75075 12.568 3.05973C12.349 2.89822 12.13 2.74822 11.9034 2.60522C10.9524 1.68169 12.028 0.923165 12.277 0.833162C12.5375 0.739159 12.3675 0.41615 11.5259 0.42015C10.6844 0.42365 9.91439 0.705658 8.93286 1.08117C8.78935 1.13767 8.63835 1.17867 8.48384 1.21267C7.59332 1.04367 6.66829 1.00617 5.70226 1.11517C3.88321 1.31768 2.43016 2.1777 1.36213 3.64575C0.0790928 5.4103 -0.222916 7.41536 0.146595 9.50642C0.535106 11.7105 1.66014 13.535 3.38869 14.9616C5.18125 16.4406 7.24581 17.1657 9.60138 17.0266C11.0319 16.9441 12.6245 16.7526 14.421 15.2321C14.874 15.4576 15.3496 15.5476 16.1381 15.6151C16.7456 15.6716 17.3306 15.5851 17.7836 15.4911C18.4931 15.3411 18.4441 14.6841 18.1876 14.5636C16.1081 13.595 16.5646 13.9891 16.1496 13.67C17.2061 12.42 18.8202 10.1979 19.3182 7.17235C19.3672 6.83834 19.4297 6.36783 19.4222 6.09732C19.4182 5.93231 19.4562 5.86831 19.6447 5.84931C20.1657 5.78931 20.6712 5.64681 21.1357 5.3913C22.4833 4.65528 23.0268 3.44624 23.1548 1.9972C23.1738 1.77569 23.1508 1.54668 22.9168 1.43018ZM11.1749 14.4736C9.15936 12.889 8.18184 12.3675 7.77832 12.39C7.40081 12.4125 7.46881 12.8445 7.55182 13.126C7.63882 13.404 7.75182 13.5955 7.91033 13.8396C8.01983 14.0011 8.09533 14.2411 7.80083 14.4216C7.15181 14.8231 6.02327 14.2866 5.97027 14.2601C4.65673 13.4865 3.5587 12.4655 2.78467 11.069C2.03715 9.72493 1.60314 8.28289 1.53164 6.74384C1.51264 6.37233 1.62214 6.24082 1.99215 6.17332C2.47916 6.08332 2.98118 6.06432 3.46769 6.13582C5.52476 6.43633 7.27581 7.35586 8.74385 8.8129C9.58188 9.64243 10.2159 10.634 10.8689 11.6025C11.5634 12.631 12.3105 13.611 13.262 14.4146C13.598 14.6961 13.866 14.9101 14.1225 15.0681C13.349 15.1546 12.058 15.1731 11.1749 14.4746L11.1749 14.4736ZM12.141 8.25988C12.141 8.09488 12.273 7.96338 12.439 7.96338C12.4765 7.96338 12.5105 7.97088 12.541 7.98188C12.5825 7.99688 12.6205 8.01938 12.6505 8.05338C12.7035 8.10588 12.7335 8.18088 12.7335 8.25988C12.7335 8.42489 12.6015 8.55639 12.4355 8.55639C12.2695 8.55639 12.141 8.42489 12.141 8.25988ZM15.1415 9.79893C14.949 9.87793 14.7565 9.94544 14.5715 9.95294C14.2845 9.96794 13.9715 9.85143 13.8015 9.70893C13.5375 9.48742 13.3485 9.36342 13.2695 8.97691C13.2355 8.8119 13.2545 8.55639 13.2845 8.40989C13.3525 8.09438 13.277 7.89187 13.0545 7.70787C12.8735 7.55786 12.643 7.51636 12.39 7.51636C12.2955 7.51636 12.209 7.47486 12.1445 7.44136C12.039 7.38886 11.9519 7.25735 12.035 7.09585C12.0615 7.04335 12.19 6.91584 12.22 6.89334C12.5635 6.69784 12.9595 6.76184 13.326 6.90834C13.6655 7.04735 13.9225 7.30236 14.292 7.66287C14.6695 8.09838 14.7375 8.21838 14.9525 8.54539C15.1225 8.8009 15.277 9.06341 15.3831 9.36392C15.4471 9.55142 15.3641 9.70493 15.1415 9.79893Z';

  var ICONS = {
    back: '<path d="M14.8 5.5 8.2 12l6.6 6.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevron: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
    check: '<path d="m5 12.7 4.5 4.4L19.3 6.9"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.2"/><circle cx="8.4" cy="9.4" r="1.4"/><path d="m5.2 17 4.4-4.4 3.1 3 2.4-2.3 3.9 3.7"/>',
    sprites: '<path d="M11.2 3.4c.5 3.9 2.4 5.8 6.3 6.3-3.9.5-5.8 2.4-6.3 6.3-.5-3.9-2.4-5.8-6.3-6.3 3.9-.5 5.8-2.4 6.3-6.3Z"/><path d="M18.4 14.3c.25 1.9 1.2 2.85 3.1 3.1-1.9.25-2.85 1.2-3.1 3.1-.25-1.9-1.2-2.85-3.1-3.1 1.9-.25 2.85-1.2 3.1-3.1Z"/>',
    layers: '<path d="m12 3.7 9 4.7-9 4.7-9-4.7 9-4.7Z"/><path d="m3.6 12.7 8.4 4.4 8.4-4.4M3.6 16.8l8.4 4.4 8.4-4.4"/>',
    reset: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.7 4.6V9H15.3"/>',
    plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>'
  };
  ICONS.sparkles = ICONS.sprites;

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function clamp(value, lo, hi) {
    return value < lo ? lo : (value > hi ? hi : value);
  }

  function pad2(n) {
    n = Math.round(n);
    return (n < 16 ? '0' : '') + n.toString(16);
  }

  function rgbToHex(rgb) {
    return '#' + pad2(clamp(rgb.r, 0, 255)) + pad2(clamp(rgb.g, 0, 255)) + pad2(clamp(rgb.b, 0, 255));
  }

  function hexToRgb(hex) {
    var h = String(hex == null ? '' : hex).replace(/^#/, '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 0, g: 0, b: 0 };
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }

  function rgbText(rgb) {
    return Math.round(rgb.r) + ', ' + Math.round(rgb.g) + ', ' + Math.round(rgb.b);
  }

  function rgba(hex, alpha) {
    return 'rgba(' + rgbText(hexToRgb(hex)) + ', ' + alpha + ')';
  }

  function rgbToHsl(rgb) {
    var r = rgb.r / 255;
    var g = rgb.g / 255;
    var b = rgb.b / 255;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var h = 0;
    var s = 0;
    var l = (max + min) / 2;
    var d = max - min;
    if (d !== 0) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h: h, s: s, l: l };
  }

  function hueToRgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }

  function hslToRgb(h, s, l) {
    var hh = ((h % 360) + 360) % 360 / 360;
    var r;
    var g;
    var b;
    if (s === 0) {
      r = g = b = l;
    } else {
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      r = hueToRgb(p, q, hh + 1 / 3);
      g = hueToRgb(p, q, hh);
      b = hueToRgb(p, q, hh - 1 / 3);
    }
    return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
  }

  function hslToHex(h, s, l) {
    return rgbToHex(hslToRgb(h, s, clamp(l, 0, 1)));
  }

  function linearize(c) {
    c = c / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(rgb) {
    return 0.2126 * linearize(rgb.r) + 0.7152 * linearize(rgb.g) + 0.0722 * linearize(rgb.b);
  }

  function contrastInk(hex) {
    return relativeLuminance(hexToRgb(hex)) > 0.42 ? '#04283a' : '#ffffff';
  }

  function toneAnchor(hex) {
    var y = relativeLuminance(hexToRgb(hex));
    var l = y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
    return clamp(Math.round(l), 6, 96);
  }

  function icon(name) {
    return '<svg class="ow-orca-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.sparkles) + '</svg>';
  }

  function whale(extraClass) {
    return '<svg class="ow-orca-whale' + (extraClass ? ' ' + extraClass : '') + '" viewBox="0 0 23.16 17.04" fill="currentColor" aria-hidden="true"><path d="' + WHALE_PATH + '"/></svg>';
  }

  function closestEl(node, selector) {
    var el = node;
    while (el && el !== doc) {
      if (el.nodeType === 1) {
        var fn = el.closest || el.msMatchesSelector || el.webkitMatchesSelector;
        if (fn) return fn.call(el, selector);
      }
      el = el.parentNode;
    }
    return null;
  }

  function sanitizeFontName(value) {
    var s = String(value == null ? '' : value);
    s = s.split(',')[0];
    s = s.replace(/["'\\;{}<>\n\r\t]/g, '').replace(/^\s+|\s+$/g, '');
    return s.slice(0, 60);
  }

  function fontStack(name, kind) {
    var clean = sanitizeFontName(name);
    var isCode = kind === 'code';
    var fallback = isCode ? FALLBACK_MONO : FALLBACK_SANS;
    var head;
    if (!clean) head = isCode ? '"DejaVu Sans Mono"' : '"MiSans VF"';
    else if (GENERIC_FONTS[clean]) head = clean;
    else head = '"' + clean + '"';
    return head + ', ' + fallback;
  }

  /* ------------------------------------------------------------------ */
  /* Tonal palettes (M3-style 12-step ramps, real extraction from image) */
  /* ------------------------------------------------------------------ */

  function buildRamp(baseHex) {
    var base = /^#[0-9a-fA-F]{6}$/.test(String(baseHex || '')) ? String(baseHex) : '#808080';
    var hsl = rgbToHsl(hexToRgb(base));
    var anchor = toneAnchor(base);
    function at(tone) {
      var t = clamp(Number(tone) || 0, 0, 100);
      var l;
      if (t <= anchor) l = hsl.l * (t / anchor);
      else l = hsl.l + (1 - hsl.l) * ((t - anchor) / (100 - anchor));
      return hslToHex(hsl.h, hsl.s, l);
    }
    var tones = {};
    for (var i = 0; i < TONES.length; i++) tones[TONES[i]] = at(TONES[i]);
    return { base: base, anchor: anchor, at: at, tones: tones };
  }

  function buildPalette(bases) {
    var pal = {};
    for (var i = 0; i < ROLE_KEYS.length; i++) {
      var role = ROLE_KEYS[i];
      pal[role] = buildRamp(bases && bases[role] ? bases[role] : '#808080');
    }
    return pal;
  }

  function isValidBases(bases) {
    if (!bases || typeof bases !== 'object') return false;
    for (var i = 0; i < ROLE_KEYS.length; i++) {
      if (!/^#[0-9a-fA-F]{6}$/.test(String(bases[ROLE_KEYS[i]] || ''))) return false;
    }
    return true;
  }

  function defaultTones(dark) {
    var t = dark ? 80 : 40;
    var out = {};
    for (var i = 0; i < ROLE_KEYS.length; i++) out[ROLE_KEYS[i]] = t;
    return out;
  }

  function effectiveTones(state, dark) {
    var def = defaultTones(dark);
    if (!state || state.toneAuto || !state.tones) return def;
    var out = {};
    for (var i = 0; i < ROLE_KEYS.length; i++) {
      var role = ROLE_KEYS[i];
      var n = Number(state.tones[role]);
      out[role] = TONES.indexOf(n) >= 0 ? n : def[role];
    }
    return out;
  }

  function activeBases(state, dark) {
    if (state && state.wallpaper && isValidBases(state.wallpaperBases)) return state.wallpaperBases;
    return PRESET_BASES[dark ? 'night' : 'day'];
  }

  function buildBasesFromRgb(rgb) {
    var hsl = rgbToHsl(rgb);
    var h = hsl.h;
    var s = hsl.s;
    var l = clamp(hsl.l, 0.32, 0.72);
    if (s < 0.08) {
      h = 208;
      s = 0.14 + s * 0.5;
    } else {
      s = Math.max(s, 0.12);
    }
    function rot(deg) {
      return ((h + deg) % 360 + 360) % 360;
    }
    return {
      primary: rgbToHex(rgb),
      bases: {
        primary: hslToHex(h, s, l),
        secondary: hslToHex(rot(8), clamp(s * 0.5, 0.10, 0.55), clamp(l + 0.07, 0.34, 0.76)),
        tertiary: hslToHex(rot(58), clamp(s * 0.82, 0.18, 0.82), clamp(l + 0.04, 0.34, 0.76)),
        neutral: hslToHex(h, clamp(s * 0.16, 0.04, 0.16), clamp(l, 0.36, 0.72)),
        neutralVariant: hslToHex(h, clamp(s * 0.24, 0.06, 0.24), clamp(l - 0.03, 0.32, 0.68))
      }
    };
  }

  /* Downsample to 48×48, quantise RGB to 4-bit buckets, pick the dominant
     bucket (weighted a little towards saturated / mid-light pixels). */
  function extractDominantColor(img) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    var canvas = doc.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var scale = Math.max(48 / w, 48 / h);
    var dw = w * scale;
    var dh = h * scale;
    try {
      ctx.drawImage(img, (48 - dw) / 2, (48 - dh) / 2, dw, dh);
    } catch (e) {
      return null;
    }
    var data;
    try {
      data = ctx.getImageData(0, 0, 48, 48).data;
    } catch (e2) {
      return null;
    }
    var buckets = {};
    var weightSum = 0;
    for (var i = 0; i < data.length; i += 4) {
      var alpha = data[i + 3];
      if (alpha < 128) continue;
      var r = data[i];
      var g = data[i + 1];
      var b = data[i + 2];
      var max = Math.max(r, g, b);
      var min = Math.min(r, g, b);
      var sat = max === 0 ? 0 : (max - min) / max;
      var luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      var weight = 0.35 + sat * 1.5 + (1 - Math.abs(luma - 0.5)) * 0.5;
      var key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      var bucket = buckets[key];
      if (!bucket) {
        bucket = { w: 0, r: 0, g: 0, b: 0 };
        buckets[key] = bucket;
      }
      bucket.w += weight;
      bucket.r += r * weight;
      bucket.g += g * weight;
      bucket.b += b * weight;
      weightSum += weight;
    }
    if (!weightSum) return null;
    var best = null;
    for (var k in buckets) {
      if (!Object.prototype.hasOwnProperty.call(buckets, k)) continue;
      if (!best || buckets[k].w > best.w) best = buckets[k];
    }
    if (!best) return null;
    return {
      r: Math.round(best.r / best.w),
      g: Math.round(best.g / best.w),
      b: Math.round(best.b / best.w)
    };
  }

  function compressWallpaper(img) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) return '';
    var attempts = [
      { max: 1280, q: 0.82 },
      { max: 1024, q: 0.78 },
      { max: 800, q: 0.70 },
      { max: 640, q: 0.62 },
      { max: 480, q: 0.55 }
    ];
    var best = '';
    for (var i = 0; i < attempts.length; i++) {
      var scale = Math.min(1, attempts[i].max / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * scale));
      var ch = Math.max(1, Math.round(h * scale));
      var canvas = doc.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d');
      if (!ctx) continue;
      try {
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
      } catch (e) {
        continue;
      }
      var url = '';
      try {
        url = canvas.toDataURL('image/webp', attempts[i].q);
      } catch (e2) {
        url = '';
      }
      if (!url) {
        try {
          url = canvas.toDataURL('image/jpeg', attempts[i].q);
        } catch (e3) {
          url = '';
        }
      }
      if (!url) continue;
      best = url;
      if (url.length <= PERSIST_LIMIT) return url;
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* State + persistence                                                 */
  /* ------------------------------------------------------------------ */

  function defaultState() {
    return {
      mode: 'auto',
      blur: 26,
      opacity: 78,
      font: '',
      codeFont: '',
      wallpaper: null,
      wallpaperBases: null,
      primaryHex: null,
      toneAuto: true,
      tones: null,
      showThinking: false,
      showNames: false
    };
  }

  function cloneState(state) {
    var out = defaultState();
    if (!state) return out;
    out.mode = state.mode === 'day' || state.mode === 'night' ? state.mode : 'auto';
    out.blur = clamp(Math.round(Number(state.blur)), 0, 60);
    out.opacity = clamp(Math.round(Number(state.opacity)), 0, 100);
    if (!isFinite(out.blur)) out.blur = 26;
    if (!isFinite(out.opacity)) out.opacity = 78;
    out.font = state.font || '';
    out.codeFont = state.codeFont || '';
    out.showThinking = state.showThinking === true;
    out.showNames = state.showNames === true;
    out.wallpaper = state.wallpaper || null;
    out.primaryHex = state.primaryHex || null;
    if (state.wallpaperBases && isValidBases(state.wallpaperBases)) {
      out.wallpaperBases = {
        primary: state.wallpaperBases.primary,
        secondary: state.wallpaperBases.secondary,
        tertiary: state.wallpaperBases.tertiary,
        neutral: state.wallpaperBases.neutral,
        neutralVariant: state.wallpaperBases.neutralVariant
      };
    }
    out.toneAuto = state.toneAuto !== false;
    if (!out.toneAuto && state.tones) {
      out.tones = {};
      for (var i = 0; i < ROLE_KEYS.length; i++) {
        var role = ROLE_KEYS[i];
        var n = Number(state.tones[role]);
        if (TONES.indexOf(n) < 0) {
          out.toneAuto = true;
          out.tones = null;
          break;
        }
        out.tones[role] = n;
      }
    } else {
      out.toneAuto = true;
      out.tones = null;
    }
    return out;
  }

  function isPristineDraft() {
    if (!draft) return true;
    var base = defaultState();
    return draft.mode === base.mode &&
      draft.blur === base.blur &&
      draft.opacity === base.opacity &&
      !draft.font &&
      !draft.codeFont &&
      !draft.wallpaper &&
      draft.toneAuto === true &&
      draft.showThinking === false &&
      draft.showNames === false;
  }

  function sanitizeSaved(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = defaultState();
    if (raw.mode === 'day' || raw.mode === 'night' || raw.mode === 'auto') out.mode = raw.mode;
    if (typeof raw.blur === 'number' && isFinite(raw.blur)) out.blur = clamp(Math.round(raw.blur), 0, 60);
    if (typeof raw.opacity === 'number' && isFinite(raw.opacity)) out.opacity = clamp(Math.round(raw.opacity), 0, 100);
    if (typeof raw.font === 'string') out.font = sanitizeFontName(raw.font);
    if (typeof raw.codeFont === 'string') out.codeFont = sanitizeFontName(raw.codeFont);
    if (raw.showThinking === true) out.showThinking = true;
    if (raw.showNames === true) out.showNames = true;
    if (typeof raw.primaryHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.primaryHex)) out.primaryHex = raw.primaryHex.toLowerCase();
    if (typeof raw.wallpaper === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(raw.wallpaper) && raw.wallpaper.length <= 4000000) {
      if (isValidBases(raw.wallpaperBases)) {
        out.wallpaper = raw.wallpaper;
        out.wallpaperBases = {
          primary: raw.wallpaperBases.primary,
          secondary: raw.wallpaperBases.secondary,
          tertiary: raw.wallpaperBases.tertiary,
          neutral: raw.wallpaperBases.neutral,
          neutralVariant: raw.wallpaperBases.neutralVariant
        };
        if (!out.primaryHex) out.primaryHex = raw.wallpaperBases.primary.toLowerCase();
      }
    }
    if (raw.toneAuto === false && raw.tones && typeof raw.tones === 'object') {
      var next = {};
      var ok = true;
      for (var i = 0; i < ROLE_KEYS.length; i++) {
        var role = ROLE_KEYS[i];
        var n = Number(raw.tones[role]);
        if (TONES.indexOf(n) < 0) {
          ok = false;
          break;
        }
        next[role] = n;
      }
      if (ok) {
        out.toneAuto = false;
        out.tones = next;
      }
    }
    return out;
  }

  function readSaved() {
    var raw;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
    if (!raw) return null;
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e2) {
      return null;
    }
    return sanitizeSaved(parsed);
  }

  function persistState(state) {
    var data = cloneState(state);
    var dropped = false;
    if (data.wallpaper && data.wallpaper.length > PERSIST_LIMIT) {
      data.wallpaper = null;
      data.wallpaperBases = null;
      data.primaryHex = null;
      dropped = true;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return { ok: true, dropped: dropped };
    } catch (e) {
      if (data.wallpaper) {
        data.wallpaper = null;
        data.wallpaperBases = null;
        data.primaryHex = null;
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
          return { ok: true, dropped: true };
        } catch (e2) {}
      }
      return { ok: false, dropped: dropped };
    }
  }

  /* ------------------------------------------------------------------ */
  /* CSS variable maps + root application                               */
  /* ------------------------------------------------------------------ */

  function modePrefersDark(mode) {
    var qqMode = docEl.getAttribute('data-ohwhale-mode');
    if (qqMode === 'dark') return true;
    if (qqMode === 'light') return false;
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  function resolveDark(mode) {
    if (mode === 'night') return true;
    if (mode === 'day') return false;
    return modePrefersDark('auto');
  }

  function buildVarMap(state, dark) {
    var pal = buildPalette(activeBases(state, dark));
    var tones = effectiveTones(state, dark);
    var primary = pal.primary;
    var tp = tones.primary;
    var blue = primary.at(tp);
    var blueLight = primary.at(clamp(tp + 10, 0, 100));
    var blueDeep = primary.at(clamp(tp - 10, 0, 100));
    var cyan = primary.at(clamp(dark ? tp - 10 : tp + 36, 0, 100));
    var sendFrom = primary.at(clamp(tp + 10, 0, 100));
    var sendTo = primary.at(tp);
    var ink = contrastInk(blue);
    var chipInk = dark ? primary.at(clamp(tp + 10, 0, 100)) : primary.at(tp);
    var map = {};

    map['--ow-blue'] = blue;
    map['--ow-blue-light'] = blueLight;
    map['--ow-blue-deep'] = blueDeep;
    map['--ow-cyan'] = cyan;
    map['--ow-primary-grad'] = 'linear-gradient(135deg, ' + blueLight + ' 0%, ' + blue + ' 50%, ' + blueDeep + ' 100%)';
    map['--ow-send-from'] = sendFrom;
    map['--ow-send-to'] = sendTo;
    map['--ow-send-ink'] = ink;
    map['--ow-on-primary'] = ink;
    map['--ow-primary-container'] = dark ? primary.at(clamp(tp - 45, 0, 100)) : primary.at(clamp(tp + 45, 0, 100));
    map['--ow-chip-on-ink'] = chipInk;
    map['--ow-chip-on-bg'] = dark
      ? 'rgba(' + rgbText(hexToRgb(blue)) + ', 0.14)'
      : 'linear-gradient(135deg, ' + rgba(primary.at(clamp(tp + 50, 0, 95)), 0.72) + ', ' + rgba(primary.at(clamp(tp + 40, 0, 90)), 0.34) + ')';
    map['--ow-chip-on-line'] = rgba(chipInk, 0.24);
    map['--ow-tertiary'] = pal.tertiary.at(tones.tertiary);

    map['--ow-orca-blur'] = state.blur + 'px';
    map['--ow-orca-opacity'] = String(Math.round(state.opacity) / 100);
    map['--ow-orca-font'] = fontStack(state.font, 'sans');
    map['--ow-font'] = map['--ow-orca-font'];
    map['--ow-orca-code-font'] = fontStack(state.codeFont, 'code');

    if (state.wallpaper && /^data:image\//.test(state.wallpaper)) {
      var url = 'url("' + state.wallpaper + '")';
      map['--ow-orca-wallpaper'] = url;
      map['--ow-wall'] = url + ' center center / cover no-repeat, ' + (dark ? ORCA_GRADIENTS.night : ORCA_GRADIENTS.day);
    }
    return map;
  }

  function writeRootVars(map) {
    var k;
    for (k in lastVars) {
      if (!Object.prototype.hasOwnProperty.call(lastVars, k)) continue;
      if (!Object.prototype.hasOwnProperty.call(map, k)) {
        if (docEl.style.getPropertyValue(k) === lastVars[k]) {
          try { docEl.style.removeProperty(k); } catch (e) {}
        }
        delete lastVars[k];
      }
    }
    for (k in map) {
      if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
      var value = map[k];
      if (value == null) continue;
      try {
        if (docEl.style.getPropertyValue(k) !== value) docEl.style.setProperty(k, value);
        lastVars[k] = value;
      } catch (e2) {}
    }
  }

  function setOwnedVar(name, value) {
    try { docEl.style.setProperty(name, value); } catch (e) { return; }
    lastVars[name] = value;
  }

  function clearRootVars() {
    var k;
    for (k in lastVars) {
      if (!Object.prototype.hasOwnProperty.call(lastVars, k)) continue;
      if (docEl.style.getPropertyValue(k) === lastVars[k]) {
        try { docEl.style.removeProperty(k); } catch (e) {}
      }
    }
    lastVars = {};
  }

  function removeModeAttr() {
    if (docEl.hasAttribute('data-ow-orca-mode')) {
      try { docEl.removeAttribute('data-ow-orca-mode'); } catch (e) {}
    }
  }

  function setChatDisplayAttrs(showThinking, showNames) {
    try {
      if (showThinking) docEl.setAttribute('data-ow-orca-show-thinking', 'on');
      else docEl.removeAttribute('data-ow-orca-show-thinking');
      if (showNames) docEl.setAttribute('data-ow-orca-show-names', 'on');
      else docEl.removeAttribute('data-ow-orca-show-names');
    } catch (e) {}
  }

  function clearChatDisplayAttrs() {
    setChatDisplayAttrs(false, false);
  }

  function applyRootVars(state) {
    if (!state || !isDefaultTheme()) {
      clearChatDisplayAttrs();
      return;
    }
    var dark = resolveDark(state.mode);
    writeRootVars(buildVarMap(state, dark));
    if (state.mode === 'day' || state.mode === 'night') docEl.setAttribute('data-ow-orca-mode', state.mode);
    else removeModeAttr();
    setChatDisplayAttrs(state.showThinking === true, state.showNames === true);
  }

  /* ------------------------------------------------------------------ */
  /* DOM: entry inside the existing theme panel + own settings drawer    */
  /* ------------------------------------------------------------------ */

  function paletteMarkup() {
    var html = '';
    for (var r = 0; r < ROLE_KEYS.length; r++) {
      var role = ROLE_KEYS[r];
      var meta = ROLE_META[role];
      html += '<div class="ow-orca-palette-row">' +
        '<div class="ow-orca-role"><b>' + meta.en + '</b><span>' + meta.zh + '</span></div>' +
        '<div class="ow-orca-swatches" role="group" aria-label="' + meta.en + ' 色阶">';
      for (var t = 0; t < TONES.length; t++) {
        html += '<button type="button" class="ow-orca-swatch" data-ow-orca-role="' + role + '" data-ow-orca-tone="' + TONES[t] + '" aria-label="' + meta.en + ' 明度 ' + TONES[t] + '" aria-pressed="false"></button>';
      }
      html += '</div></div>';
    }
    return html;
  }

  function datalistMarkup(options) {
    var html = '';
    for (var i = 0; i < options.length; i++) html += '<option value="' + options[i] + '"></option>';
    return html;
  }

  function settingsMarkup() {
    var toneLabels = '';
    for (var i = 0; i < TONES.length; i++) toneLabels += '<span>' + TONES[i] + '</span>';
    return '' +
      '<div class="ow-orca-bg" aria-hidden="true"></div>' +
      '<div class="ow-orca-sheet">' +
        '<header class="ow-orca-head">' +
          '<button type="button" id="ow-orca-back" class="ow-orca-round" aria-label="返回">' + icon('back') + '</button>' +
          '<div class="ow-orca-heading">' +
            '<span class="ow-orca-kicker">ORCA GLASS · 外观设置</span>' +
            '<h2 id="ow-orca-title" class="ow-orca-title">虎鲸 Orca · 外观</h2>' +
          '</div>' +
          '<button type="button" id="ow-orca-close" class="ow-orca-round" aria-label="关闭外观设置">' + icon('close') + '</button>' +
        '</header>' +
        '<div class="ow-orca-body" id="ow-orca-body">' +

          '<section class="ow-orca-card ow-orca-card-wall">' +
            '<div class="ow-orca-sec-head">' +
              '<div><div class="ow-orca-sec-title">壁纸</div><div class="ow-orca-sec-sub">从壁纸自动取色，明暗跟随系统</div></div>' +
              '<span class="ow-orca-pill" id="ow-orca-pick-chip">预设色板</span>' +
            '</div>' +
            '<div class="ow-orca-wall-row">' +
              '<div class="ow-orca-wall-thumb" id="ow-orca-wall-thumb">' +
                '<span class="ow-orca-wall-label" id="ow-orca-wall-label">极地冰海</span>' +
                whale('ow-orca-wall-whale') +
              '</div>' +
              '<div class="ow-orca-wall-info">' +
                '<div class="ow-orca-mode" role="group" aria-label="外观模式">' +
                  '<button type="button" class="ow-orca-mode-btn" id="ow-orca-mode-day" aria-pressed="false">白昼</button>' +
                  '<button type="button" class="ow-orca-mode-btn" id="ow-orca-mode-night" aria-pressed="false">夜航</button>' +
                  '<button type="button" class="ow-orca-mode-btn" id="ow-orca-mode-auto" aria-pressed="false">自动</button>' +
                '</div>' +
                '<div class="ow-orca-wall-actions">' +
                  '<button type="button" id="ow-orca-wall-pick" class="ow-orca-btn ow-orca-btn-mini">' + icon('image') + '<span>换一张壁纸</span></button>' +
                  '<button type="button" id="ow-orca-wall-clear" class="ow-orca-btn ow-orca-btn-mini ow-orca-btn-quiet" hidden>恢复默认壁纸</button>' +
                '</div>' +
                '<p class="ow-orca-hint" id="ow-orca-wall-status" role="status" aria-live="polite"></p>' +
              '</div>' +
            '</div>' +
            '<input type="file" id="ow-orca-wall-input" class="ow-orca-file" accept="image/*" tabindex="-1" aria-label="选择本地壁纸图片">' +
          '</section>' +

          '<section class="ow-orca-card ow-orca-card-palette">' +
            '<div class="ow-orca-sec-head">' +
              '<div><div class="ow-orca-sec-title">动态取色</div><div class="ow-orca-sec-sub">从壁纸提取主色，派生 5 行 M3 色阶</div></div>' +
              '<span class="ow-orca-pill">Material 3</span>' +
            '</div>' +
            '<div class="ow-orca-tone-head" aria-hidden="true">' +
              '<span class="ow-orca-role-spacer"></span>' +
              '<div class="ow-orca-tone-labels">' + toneLabels + '</div>' +
            '</div>' +
            '<div class="ow-orca-palette" id="ow-orca-palette">' + paletteMarkup() + '</div>' +
            '<div class="ow-orca-palette-meta">' +
              '<span class="ow-orca-primary-chip"><i id="ow-orca-primary-dot" aria-hidden="true"></i><span id="ow-orca-primary-text">预设</span></span>' +
              '<span class="ow-orca-legend" id="ow-orca-legend"></span>' +
            '</div>' +
            '<div class="ow-orca-palette-scale"><span>0 深 → 99 浅 · 共 12 阶</span><span>选明度 → 应用外观</span></div>' +
          '</section>' +

          '<section class="ow-orca-card ow-orca-card-material">' +
            '<div class="ow-orca-sec-head">' +
              '<div><div class="ow-orca-sec-title">材质</div><div class="ow-orca-sec-sub">多层分离渲染，模糊与不透明度无级调节</div></div>' +
              '<span class="ow-orca-pill">实时预览</span>' +
            '</div>' +
            '<div class="ow-orca-slider-row">' +
              '<div class="ow-orca-slider-head"><label class="ow-orca-slider-label" for="ow-orca-blur">模糊度 <small>BLUR</small></label><output class="ow-orca-slider-value" id="ow-orca-blur-value" for="ow-orca-blur">26 px</output></div>' +
              '<input type="range" id="ow-orca-blur" class="ow-orca-range" min="0" max="60" step="1" value="26" aria-label="玻璃模糊度，0 到 60 像素">' +
              '<div class="ow-orca-slider-scale"><span>0</span><span>60 px</span></div>' +
            '</div>' +
            '<div class="ow-orca-slider-row">' +
              '<div class="ow-orca-slider-head"><label class="ow-orca-slider-label" for="ow-orca-opacity">不透明度 <small>OPACITY</small></label><output class="ow-orca-slider-value" id="ow-orca-opacity-value" for="ow-orca-opacity">78 %</output></div>' +
              '<input type="range" id="ow-orca-opacity" class="ow-orca-range" min="0" max="100" step="1" value="78" aria-label="玻璃不透明度，0 到 100 百分比">' +
              '<div class="ow-orca-slider-scale"><span>0</span><span>100 %</span></div>' +
            '</div>' +
            '<div class="ow-orca-material-foot">' + icon('layers') + '<span><b>玻璃层独立渲染</b> · 壁纸在后面呼吸，文字在前面保持清晰</span></div>' +
          '</section>' +

          '<section class="ow-orca-card ow-orca-card-chat">' +
            '<div class="ow-orca-sec-head">' +
              '<div><div class="ow-orca-sec-title">聊天显示</div><div class="ow-orca-sec-sub">默认隐藏，按需开启</div></div>' +
              '<span class="ow-orca-pill">默认隐藏</span>' +
            '</div>' +
            '<label class="ow-orca-toggle-row" for="ow-orca-show-thinking">' +
              '<span><strong>思考过程</strong><small>显示模型回复中的思考/推理折叠区</small></span>' +
              '<input type="checkbox" id="ow-orca-show-thinking" class="ow-orca-toggle" aria-label="在对话中显示思考过程">' +
            '</label>' +
            '<label class="ow-orca-toggle-row" for="ow-orca-show-names">' +
              '<span><strong>对话人格名字</strong><small>显示气泡上的「你」与人格名称标签</small></span>' +
              '<input type="checkbox" id="ow-orca-show-names" class="ow-orca-toggle" aria-label="在对话气泡上显示人格名字">' +
            '</label>' +
            '<p class="ow-orca-hint">只影响本机显示，不改聊天历史、模型上下文或人格内容。</p>' +
          '</section>' +

          '<section class="ow-orca-card ow-orca-card-fonts">' +
            '<div class="ow-orca-sec-head">' +
              '<div><div class="ow-orca-sec-title">字体</div><div class="ow-orca-sec-sub">自由指定本机字体，缺失时自动回退默认</div></div>' +
              '<span class="ow-orca-pill" id="ow-orca-font-pill">默认</span>' +
            '</div>' +
            '<div class="ow-orca-fields">' +
              '<label class="ow-orca-field"><span class="ow-orca-field-label">正文字体</span><input type="text" class="ow-orca-input" id="ow-orca-font" list="ow-orca-font-list" placeholder="MiSans VF" maxlength="48" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
              '<label class="ow-orca-field"><span class="ow-orca-field-label">代码字体</span><input type="text" class="ow-orca-input" id="ow-orca-code-font" list="ow-orca-code-font-list" placeholder="DejaVu Sans Mono" maxlength="48" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
            '</div>' +
            '<datalist id="ow-orca-font-list">' + datalistMarkup(FONT_OPTIONS) + '</datalist>' +
            '<datalist id="ow-orca-code-font-list">' + datalistMarkup(CODE_FONT_OPTIONS) + '</datalist>' +
            '<div class="ow-orca-font-sample" id="ow-orca-font-sample">' +
              '<span class="ow-orca-sample-main">鲸 · 极地冰海 <span class="ow-orca-sample-latin">Aa 0123</span></span>' +
              '<code class="ow-orca-sample-code" id="ow-orca-code-sample">const orca = "深海夜航";</code>' +
            '</div>' +
            '<p class="ow-orca-hint">可输入任意本机字体名，或从列表选择；未安装时自动回退默认字体。</p>' +
          '</section>' +

          '<div class="ow-orca-footnote">' + icon('sparkles') + '<div><b>换一张壁纸，整套界面跟着呼吸</b><span>M3 色板与玻璃材质平滑过渡 · 外观设置只保存在本机</span></div></div>' +
        '</div>' +
        '<footer class="ow-orca-foot">' +
          '<div class="ow-orca-status" id="ow-orca-status" role="status" aria-live="polite"></div>' +
          '<div class="ow-orca-foot-actions">' +
            '<button type="button" id="ow-orca-reset" class="ow-orca-btn ow-orca-btn-ghost">' + icon('reset') + '<span>重置</span></button>' +
            '<button type="button" id="ow-orca-apply" class="ow-orca-btn ow-orca-btn-primary">' + icon('check') + '<span>应用外观</span></button>' +
          '</div>' +
        '</footer>' +
      '</div>';
  }

  function entryMarkup() {
    return '<button type="button" id="' + ENTRY_ID + '" class="ow-orca-entry" aria-label="虎鲸外观设置：壁纸、动态取色、玻璃材质与字体">' +
      '<span class="ow-orca-entry-ico" aria-hidden="true">' + whale('') + '</span>' +
      '<span class="ow-orca-entry-text"><strong>虎鲸外观设置</strong><small>壁纸取色 · M3 色阶 · 玻璃与字体</small></span>' +
      '<span class="ow-orca-entry-arrow" aria-hidden="true">' + icon('chevron') + '</span>' +
    '</button>';
  }

  var CSS = `
.ow-orca-entry { -webkit-appearance: none; appearance: none; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 58px; margin: 0 0 2px; padding: 10px 12px; border-radius: 16px; border: 1px solid rgba(95, 227, 200, 0.30); background: linear-gradient(135deg, rgba(77, 107, 254, 0.12), rgba(95, 227, 200, 0.10)); color: var(--ow-ink, #0f3443); font: inherit; text-align: left; cursor: pointer; box-sizing: border-box; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ow-orca-entry[hidden] { display: none !important; }
.ow-orca-entry:active { transform: scale(0.995); }
.ow-orca-entry:focus-visible { outline: 2px solid var(--ow-blue, #4d6bfe); outline-offset: 2px; }
.ow-orca-entry-ico { flex: none; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: linear-gradient(135deg, #4d6bfe 0%, #1b93c9 52%, #5fe3c8 100%); color: #f4fbff; box-shadow: 0 6px 16px rgba(77, 107, 254, 0.28); }
.ow-orca-entry-ico .ow-orca-whale { width: 22px; height: auto; }
.ow-orca-entry-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ow-orca-entry-text strong { font-size: 14px; font-weight: 750; line-height: 1.25; color: var(--ow-ink, #0f3443); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ow-orca-entry-text small { font-size: 10.5px; line-height: 1.3; color: var(--ow-muted, #72909c); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ow-orca-entry-arrow { flex: none; display: flex; color: var(--ow-muted, #72909c); }
.ow-orca-ico { display: block; flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ow-orca-entry-arrow .ow-orca-ico { width: 18px; height: 18px; }
.ow-orca-whale { display: block; width: 22px; height: auto; fill: currentColor; }

body.ow-orca-open { overflow: hidden !important; }

#ow-orca-settings { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 300; display: flex; align-items: stretch; justify-content: center; width: 100%; height: 100%; height: 100dvh; color: var(--ow-orca-ui-ink, #0a2433); font-family: "MiSans VF", "MiSans", "HarmonyOS Sans SC", "PingFang SC", "Noto Sans CJK SC", "Noto Sans SC", system-ui, -apple-system, sans-serif; font-size: 14px; line-height: 1.45; -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
#ow-orca-settings[hidden] { display: none !important; }
#ow-orca-settings, #ow-orca-settings *, #ow-orca-settings *::before, #ow-orca-settings *::after { box-sizing: border-box; }
#ow-orca-settings button, #ow-orca-settings input { font-family: inherit; }
#ow-orca-settings button { -webkit-appearance: none; appearance: none; }
#ow-orca-settings { --ow-orca-role-w: 70px; }

#ow-orca-settings[data-ow-orca-ui-mode="night"] {
  --ow-orca-ui-ink: #e9f6fc;
  --ow-orca-ui-ink-soft: #b9d9e8;
  --ow-orca-ui-muted: #8fb2c4;
  --ow-orca-ui-card-rgb: 8, 30, 45;
  --ow-orca-ui-line: rgba(160, 226, 255, 0.18);
  --ow-orca-ui-line-soft: rgba(160, 226, 255, 0.10);
  --ow-orca-ui-bg: #04131e;
  --ow-orca-ui-wall: radial-gradient(120% 70% at 82% 0%, rgba(95, 227, 200, 0.20) 0%, rgba(95, 227, 200, 0) 58%), radial-gradient(90% 60% at 0% 100%, rgba(215, 188, 255, 0.16) 0%, rgba(215, 188, 255, 0) 60%), linear-gradient(166deg, #04131e 0%, #071e2d 48%, #0a2c3f 100%);
  --ow-orca-ui-veil: linear-gradient(180deg, rgba(2, 10, 18, 0.26) 0%, rgba(2, 10, 18, 0.06) 28%, rgba(2, 10, 18, 0.34) 100%);
  --ow-orca-ui-danger: #f2ba7d;
  --ow-orca-ui-thumb-overlay: linear-gradient(180deg, rgba(4, 19, 30, 0.02) 20%, rgba(4, 19, 30, 0.55) 100%);
  --ow-orca-ui-shadow: 0 18px 44px rgba(0, 0, 0, 0.34);
}
#ow-orca-settings[data-ow-orca-ui-mode="day"] {
  --ow-orca-ui-ink: #0a2433;
  --ow-orca-ui-ink-soft: #355669;
  --ow-orca-ui-muted: #627f91;
  --ow-orca-ui-card-rgb: 255, 255, 255;
  --ow-orca-ui-line: rgba(255, 255, 255, 0.78);
  --ow-orca-ui-line-soft: rgba(10, 36, 51, 0.10);
  --ow-orca-ui-bg: #eef8ff;
  --ow-orca-ui-wall: radial-gradient(110% 65% at 80% 0%, rgba(77, 107, 254, 0.18) 0%, rgba(77, 107, 254, 0) 60%), radial-gradient(80% 55% at 0% 100%, rgba(168, 232, 247, 0.35) 0%, rgba(168, 232, 247, 0) 60%), linear-gradient(166deg, #f7fcff 0%, #e9f5ff 48%, #dceefb 100%);
  --ow-orca-ui-veil: linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.06) 28%, rgba(235, 248, 255, 0.36) 100%);
  --ow-orca-ui-danger: #a84559;
  --ow-orca-ui-thumb-overlay: linear-gradient(180deg, rgba(4, 19, 30, 0.02) 20%, rgba(4, 19, 30, 0.50) 100%);
  --ow-orca-ui-shadow: 0 18px 44px rgba(14, 74, 102, 0.16);
}

.ow-orca-bg { position: absolute; top: 0; right: 0; bottom: 0; left: 0; z-index: 0; background-color: var(--ow-orca-ui-bg, #04131e); background-image: var(--ow-orca-ui-wall, linear-gradient(166deg, #04131e, #0a2c3f)); background-size: cover; background-position: center; background-repeat: no-repeat; }
#ow-orca-settings.ow-orca-has-wallpaper .ow-orca-bg { background-image: var(--ow-orca-ui-wallpaper); }
.ow-orca-bg::after { content: ""; position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: var(--ow-orca-ui-veil); pointer-events: none; }

.ow-orca-sheet { position: relative; z-index: 1; display: flex; flex-direction: column; width: 100%; max-width: 560px; height: 100%; min-height: 0; overflow: hidden; animation: ow-orca-rise 0.28s cubic-bezier(0.2, 0.85, 0.25, 1) both; }

.ow-orca-head { flex: none; display: flex; align-items: center; gap: 10px; min-height: 54px; padding: calc(8px + env(safe-area-inset-top, 0px)) 14px 8px; }
.ow-orca-round { flex: none; width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border-radius: 50%; border: 1px solid var(--ow-orca-ui-line); background: rgba(var(--ow-orca-ui-card-rgb), 0.42); color: var(--ow-orca-ui-ink); cursor: pointer; touch-action: manipulation; }
.ow-orca-round:active { transform: scale(0.96); }
.ow-orca-heading { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.ow-orca-kicker { font-size: 9px; font-weight: 700; letter-spacing: 0.16em; line-height: 1.2; color: var(--ow-orca-ui-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ow-orca-title { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.25; color: var(--ow-orca-ui-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.ow-orca-body { flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 10px; padding: 4px 14px 16px; touch-action: pan-y; }

.ow-orca-card { position: relative; flex: none; padding: 12px; border-radius: 22px; border: 1px solid var(--ow-orca-ui-line); background: rgba(var(--ow-orca-ui-card-rgb), 0.62); background: linear-gradient(145deg, rgba(var(--ow-orca-ui-card-rgb), calc(0.30 + var(--ow-orca-opacity, 0.78) * 0.46)), rgba(var(--ow-orca-ui-card-rgb), calc(0.18 + var(--ow-orca-opacity, 0.78) * 0.34))); box-shadow: var(--ow-orca-ui-shadow), inset 0 1px 0 rgba(255, 255, 255, 0.22); -webkit-backdrop-filter: blur(var(--ow-orca-blur, 26px)) saturate(1.15); backdrop-filter: blur(var(--ow-orca-blur, 26px)) saturate(1.15); }
.ow-orca-sec-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.ow-orca-sec-title { font-size: 13.5px; font-weight: 750; line-height: 1.3; color: var(--ow-orca-ui-ink); }
.ow-orca-sec-sub { margin-top: 2px; font-size: 10px; line-height: 1.4; color: var(--ow-orca-ui-muted); }
.ow-orca-pill { flex: none; display: inline-flex; align-items: center; gap: 4px; max-width: 46%; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--ow-orca-ui-line); background: rgba(var(--ow-orca-ui-card-rgb), 0.28); color: var(--ow-orca-ui-ink-soft); font-size: 9.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.ow-orca-wall-row { display: flex; align-items: stretch; gap: 11px; }
.ow-orca-wall-thumb { position: relative; flex: 0 0 104px; width: 104px; height: 116px; border-radius: 18px; overflow: hidden; border: 1px solid var(--ow-orca-ui-line); background-color: var(--ow-orca-ui-bg); background-image: var(--ow-orca-ui-wall, linear-gradient(166deg, #04131e, #0a2c3f)); background-size: cover; background-position: center; background-repeat: no-repeat; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3); }
.ow-orca-wall-thumb::after { content: ""; position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: var(--ow-orca-ui-thumb-overlay); pointer-events: none; }
.ow-orca-wall-label { position: absolute; z-index: 1; top: 8px; left: 8px; max-width: calc(100% - 16px); padding: 2px 7px; border-radius: 999px; background: rgba(4, 19, 30, 0.46); color: #f2fbff; font-size: 9px; font-weight: 650; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.ow-orca-wall-whale { position: absolute; z-index: 1; left: 50%; bottom: 14px; width: 72%; height: auto; transform: translateX(-50%); color: #f4fbff; fill: currentColor; filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.28)); }
.ow-orca-wall-info { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.ow-orca-mode { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; padding: 3px; border-radius: 14px; border: 1px solid var(--ow-orca-ui-line-soft); background: rgba(var(--ow-orca-ui-card-rgb), 0.26); }
.ow-orca-mode-btn { min-height: 32px; padding: 0 4px; border: 0; border-radius: 11px; background: transparent; color: var(--ow-orca-ui-ink-soft); font-size: 12px; font-weight: 650; line-height: 1; cursor: pointer; touch-action: manipulation; }
.ow-orca-mode-btn.is-on { background: linear-gradient(135deg, var(--ow-orca-ui-accent, #4d6bfe) 0%, var(--ow-orca-ui-accent-deep, #2f4fe0) 100%); color: var(--ow-orca-ui-accent-ink, #ffffff); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.16); }
.ow-orca-wall-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.ow-orca-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 14px; border-radius: 14px; border: 1px solid var(--ow-orca-ui-line); background: rgba(var(--ow-orca-ui-card-rgb), 0.38); color: var(--ow-orca-ui-ink); font-size: 12px; font-weight: 650; line-height: 1.2; cursor: pointer; touch-action: manipulation; }
.ow-orca-btn:active { transform: scale(0.985); }
.ow-orca-btn[hidden] { display: none !important; }
.ow-orca-btn[disabled] { opacity: 0.55; pointer-events: none; }
.ow-orca-btn .ow-orca-ico { width: 15px; height: 15px; }
.ow-orca-btn-mini { min-height: 32px; padding: 6px 10px; border-radius: 11px; font-size: 11px; }
.ow-orca-btn-mini .ow-orca-ico { width: 14px; height: 14px; }
.ow-orca-btn-quiet { background: transparent; color: var(--ow-orca-ui-ink-soft); }
.ow-orca-btn-primary { background: linear-gradient(135deg, var(--ow-orca-ui-accent, #4d6bfe) 0%, var(--ow-orca-ui-accent-deep, #2f4fe0) 100%); color: var(--ow-orca-ui-accent-ink, #ffffff); border-color: transparent; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18); }
.ow-orca-hint { margin: 0; font-size: 10px; line-height: 1.45; color: var(--ow-orca-ui-muted); }
.ow-orca-hint.is-error { color: var(--ow-orca-ui-danger); }
.ow-orca-file { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; opacity: 0; pointer-events: none; }

.ow-orca-tone-head { display: flex; align-items: center; gap: 8px; margin-bottom: 3px; }
.ow-orca-role-spacer { flex: 0 0 var(--ow-orca-role-w, 70px); width: var(--ow-orca-role-w, 70px); }
.ow-orca-tone-labels { flex: 1 1 auto; min-width: 0; display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 2px; }
.ow-orca-tone-labels span { text-align: center; font-family: "DejaVu Sans Mono", ui-monospace, monospace; font-size: 8px; line-height: 1.2; color: var(--ow-orca-ui-muted); }
.ow-orca-palette { display: flex; flex-direction: column; gap: 3px; }
.ow-orca-palette-row { display: flex; align-items: center; gap: 8px; min-height: 22px; }
.ow-orca-role { flex: 0 0 var(--ow-orca-role-w, 70px); width: var(--ow-orca-role-w, 70px); min-width: 0; display: flex; flex-direction: column; gap: 0; line-height: 1.15; }
.ow-orca-role b { font-size: 8.4px; font-weight: 750; letter-spacing: -0.01em; color: var(--ow-orca-ui-ink); white-space: normal; overflow-wrap: anywhere; }
.ow-orca-role span { font-size: 8.2px; color: var(--ow-orca-ui-muted); white-space: nowrap; }
.ow-orca-swatches { flex: 1 1 auto; min-width: 0; display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 2px; }
.ow-orca-swatch { position: relative; display: block; width: 100%; height: 22px; min-width: 0; padding: 0; border: 0; border-radius: 6px; background: #888888; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08); transition: transform 0.12s ease; touch-action: manipulation; }
.ow-orca-swatch:active { transform: scale(0.92); }
.ow-orca-swatch.is-on::after { content: ""; position: absolute; top: 50%; left: 50%; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; border: 2px solid var(--ow-orca-dot, #ffffff); box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25); }
.ow-orca-palette-meta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--ow-orca-ui-line-soft); }
.ow-orca-primary-chip { display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-size: 10px; color: var(--ow-orca-ui-ink-soft); }
.ow-orca-primary-chip i { flex: none; width: 10px; height: 10px; border-radius: 50%; border: 1px solid var(--ow-orca-ui-line); background: var(--ow-orca-ui-accent, #4d6bfe); }
.ow-orca-legend { font-size: 9.5px; color: var(--ow-orca-ui-muted); }
.ow-orca-palette-scale { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; font-size: 9px; line-height: 1.4; color: var(--ow-orca-ui-muted); }

.ow-orca-slider-row { padding: 8px 0 4px; }
.ow-orca-slider-row + .ow-orca-slider-row { border-top: 1px solid var(--ow-orca-ui-line-soft); }
.ow-orca-slider-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
.ow-orca-slider-label { font-size: 11.5px; font-weight: 650; color: var(--ow-orca-ui-ink); }
.ow-orca-slider-label small { margin-left: 4px; font-size: 8.5px; font-weight: 600; letter-spacing: 0.08em; color: var(--ow-orca-ui-muted); }
.ow-orca-slider-value { font-family: "DejaVu Sans Mono", ui-monospace, monospace; font-size: 12px; font-weight: 700; color: var(--ow-orca-ui-accent, #4d6bfe); }
.ow-orca-range { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 28px; margin: 0; padding: 0; background: transparent; }
.ow-orca-range::-webkit-slider-runnable-track { height: 6px; border-radius: 999px; background: linear-gradient(90deg, var(--ow-orca-ui-accent, #4d6bfe) 0%, var(--ow-orca-ui-accent-deep, #2f4fe0) var(--ow-orca-ui-fill, 50%), rgba(var(--ow-orca-ui-card-rgb), 0.28) var(--ow-orca-ui-fill, 50%), rgba(var(--ow-orca-ui-card-rgb), 0.28) 100%); }
.ow-orca-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 20px; height: 20px; margin-top: -7px; border-radius: 50%; border: 2px solid var(--ow-orca-ui-accent, #4d6bfe); background: #ffffff; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25); }
.ow-orca-range::-moz-range-track { height: 6px; border-radius: 999px; background: rgba(var(--ow-orca-ui-card-rgb), 0.28); }
.ow-orca-range::-moz-range-progress { height: 6px; border-radius: 999px; background: var(--ow-orca-ui-accent, #4d6bfe); }
.ow-orca-range::-moz-range-thumb { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--ow-orca-ui-accent, #4d6bfe); background: #ffffff; }
.ow-orca-slider-scale { display: flex; justify-content: space-between; font-family: "DejaVu Sans Mono", ui-monospace, monospace; font-size: 8.5px; color: var(--ow-orca-ui-muted); }
.ow-orca-material-foot, .ow-orca-footnote { display: flex; align-items: flex-start; gap: 7px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--ow-orca-ui-line-soft); font-size: 9.5px; line-height: 1.45; color: var(--ow-orca-ui-muted); }
.ow-orca-material-foot .ow-orca-ico, .ow-orca-footnote .ow-orca-ico { width: 14px; height: 14px; margin-top: 1px; color: var(--ow-orca-ui-accent, #4d6bfe); }
.ow-orca-material-foot b, .ow-orca-footnote b { display: block; font-weight: 650; color: var(--ow-orca-ui-ink-soft); }
.ow-orca-footnote { flex: none; margin: 0; padding: 4px 4px 6px; border-top: 0; }
.ow-orca-footnote span { display: block; }

.ow-orca-fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ow-orca-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ow-orca-field-label { font-size: 10px; font-weight: 650; color: var(--ow-orca-ui-muted); }
.ow-orca-input { width: 100%; min-width: 0; height: 40px; padding: 0 11px; border-radius: 12px; border: 1px solid var(--ow-orca-ui-line); background: rgba(var(--ow-orca-ui-card-rgb), 0.34); color: var(--ow-orca-ui-ink); font-size: 12.5px; outline: none; }
.ow-orca-input::placeholder { color: var(--ow-orca-ui-muted); opacity: 0.8; }
.ow-orca-font-sample { margin-top: 10px; padding: 10px 11px; border-radius: 14px; border: 1px solid var(--ow-orca-ui-line-soft); background: rgba(var(--ow-orca-ui-card-rgb), 0.24); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ow-orca-sample-main { font-size: 14px; font-weight: 650; color: var(--ow-orca-ui-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ow-orca-sample-latin { margin-left: 4px; font-weight: 600; color: var(--ow-orca-ui-accent, #4d6bfe); }
.ow-orca-sample-code { display: block; font-size: 11px; line-height: 1.5; color: var(--ow-orca-ui-ink-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ow-orca-fonts-hint { margin-top: 8px; }
.ow-orca-toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-top: 1px solid var(--ow-orca-ui-line-soft); cursor: pointer; }
.ow-orca-toggle-row > span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ow-orca-toggle-row strong { font-size: 12.5px; font-weight: 700; color: var(--ow-orca-ui-ink); }
.ow-orca-toggle-row small { font-size: 10.5px; line-height: 1.35; color: var(--ow-orca-ui-muted); }
.ow-orca-toggle { flex: none; width: 21px; height: 21px; margin: 0; accent-color: var(--ow-orca-ui-accent, #4d6bfe); }

.ow-orca-foot { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 7px 14px calc(10px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--ow-orca-ui-line-soft); background: linear-gradient(180deg, rgba(var(--ow-orca-ui-card-rgb), 0) 0%, rgba(var(--ow-orca-ui-card-rgb), 0.30) 40%, rgba(var(--ow-orca-ui-card-rgb), 0.46) 100%); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); }
.ow-orca-status { min-height: 14px; font-size: 10.5px; line-height: 1.35; color: var(--ow-orca-ui-muted); text-align: center; }
.ow-orca-status.is-error { color: var(--ow-orca-ui-danger); }
.ow-orca-foot-actions { display: flex; gap: 8px; }
.ow-orca-foot-actions .ow-orca-btn { flex: 1 1 0; min-height: 44px; font-size: 13px; }
.ow-orca-foot-actions .ow-orca-btn-primary { flex: 1.7 1 0; }

.ow-orca-btn:focus-visible, .ow-orca-round:focus-visible, .ow-orca-mode-btn:focus-visible, .ow-orca-swatch:focus-visible, .ow-orca-range:focus-visible, .ow-orca-input:focus-visible { outline: 2px solid var(--ow-orca-ui-accent, #4d6bfe); outline-offset: 2px; }

@keyframes ow-orca-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
@media (min-width: 440px) { .ow-orca-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
@media (max-width: 360px) {
  #ow-orca-settings { --ow-orca-role-w: 58px; }
  .ow-orca-role b { font-size: 7.6px; }
  .ow-orca-role span { font-size: 7.6px; }
  .ow-orca-wall-thumb { flex-basis: 92px; width: 92px; height: 108px; }
}
@media (prefers-reduced-motion: reduce) {
  .ow-orca-sheet, #ow-orca-settings *, .ow-orca-entry, .ow-orca-entry * { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; scroll-behavior: auto !important; }
}
`;

  var applied = null;
  var draft = null;
  var settingsEl = null;
  var entryEl = null;
  var styleEl = null;
  var ui = null;
  var panelOpen = false;
  var lastFocus = null;
  var lastVars = {};
  var wallBusy = false;
  var wallMsg = null;
  var wallMsgError = false;
  var wallpaperSeq = 0;
  var lastThemeDefault = null;
  var lastAutoDark = null;
  var checkScheduled = false;
  var started = false;

  function ensureStyle() {
    var existing = doc.getElementById(STYLE_ID);
    if (existing && existing.parentNode) {
      styleEl = existing;
      return;
    }
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.type = 'text/css';
    style.appendChild(doc.createTextNode(CSS));
    (doc.head || doc.documentElement).appendChild(style);
    styleEl = style;
  }

  function cacheUi() {
    var scope = settingsEl;
    function byId(id) { return scope.querySelector('#' + id); }
    ui = {
      body: byId('ow-orca-body'),
      back: byId('ow-orca-back'),
      close: byId('ow-orca-close'),
      apply: byId('ow-orca-apply'),
      reset: byId('ow-orca-reset'),
      status: byId('ow-orca-status'),
      pickChip: byId('ow-orca-pick-chip'),
      wallThumb: byId('ow-orca-wall-thumb'),
      wallLabel: byId('ow-orca-wall-label'),
      wallPick: byId('ow-orca-wall-pick'),
      wallClear: byId('ow-orca-wall-clear'),
      wallInput: byId('ow-orca-wall-input'),
      wallStatus: byId('ow-orca-wall-status'),
      palette: byId('ow-orca-palette'),
      legend: byId('ow-orca-legend'),
      primaryDot: byId('ow-orca-primary-dot'),
      primaryText: byId('ow-orca-primary-text'),
      blur: byId('ow-orca-blur'),
      blurValue: byId('ow-orca-blur-value'),
      opacity: byId('ow-orca-opacity'),
      opacityValue: byId('ow-orca-opacity-value'),
      font: byId('ow-orca-font'),
      codeFont: byId('ow-orca-code-font'),
      fontPill: byId('ow-orca-font-pill'),
      sample: byId('ow-orca-font-sample'),
      codeSample: byId('ow-orca-code-sample'),
      showThinking: byId('ow-orca-show-thinking'),
      showNames: byId('ow-orca-show-names'),
      modeBtns: {
        day: byId('ow-orca-mode-day'),
        night: byId('ow-orca-mode-night'),
        auto: byId('ow-orca-mode-auto')
      },
      swatches: {}
    };
    var swatchNodes = scope.querySelectorAll('.ow-orca-swatch');
    for (var i = 0; i < swatchNodes.length; i++) {
      var node = swatchNodes[i];
      var role = node.getAttribute('data-ow-orca-role');
      var tone = Number(node.getAttribute('data-ow-orca-tone'));
      if (!role) continue;
      if (!ui.swatches[role]) ui.swatches[role] = {};
      ui.swatches[role][tone] = node;
    }
  }

  function ensureSettingsRoot() {
    ensureStyle();
    if (settingsEl && doc.body && doc.body.contains(settingsEl)) return;
    var existing = doc.getElementById(PANEL_ID);
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var rootEl = doc.createElement('div');
    rootEl.id = PANEL_ID;
    rootEl.className = 'ow-orca-settings';
    rootEl.hidden = true;
    rootEl.setAttribute('role', 'dialog');
    rootEl.setAttribute('aria-modal', 'true');
    rootEl.setAttribute('aria-labelledby', 'ow-orca-title');
    rootEl.innerHTML = settingsMarkup();
    doc.body.appendChild(rootEl);
    settingsEl = rootEl;
    cacheUi();
    bindPanelEvents();
  }

  function ensureEntry() {
    if (!doc.body) return;
    if (entryEl && doc.body.contains(entryEl)) return;
    var panel = doc.getElementById('ow-theme-panel');
    if (!panel) return;
    var scroll = panel.querySelector('.ow-theme-scroll');
    if (!scroll) return;
    var old = doc.getElementById(ENTRY_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    entryEl = null;
    var tmp = doc.createElement('div');
    tmp.innerHTML = entryMarkup();
    var entry = tmp.firstChild;
    if (!entry) return;
    var addBtn = doc.getElementById('ow-theme-add');
    if (addBtn && addBtn.parentNode === scroll) {
      addBtn.insertAdjacentElement('afterend', entry);
    } else {
      var list = doc.getElementById('ow-theme-list');
      if (list && list.parentNode === scroll) scroll.insertBefore(entry, list);
      else scroll.appendChild(entry);
    }
    entry.hidden = !isDefaultTheme();
    entryEl = entry;
  }

  function isDefaultTheme() {
    return docEl.getAttribute('data-ohwhale-theme') === 'default';
  }

  function updateEntryVisibility(def) {
    if (!entryEl) return;
    entryEl.hidden = !def;
  }

  function setStatus(text, isError) {
    if (!ui || !ui.status) return;
    ui.status.textContent = text || '';
    ui.status.classList.toggle('is-error', !!isError);
  }

  function renderWallStatus() {
    if (!ui || !ui.wallStatus) return;
    var text;
    var error = false;
    if (wallBusy) {
      text = '正在取色…';
    } else if (wallMsg) {
      text = wallMsg;
      error = !!wallMsgError;
    } else if (draft && draft.wallpaper) {
      text = draft.wallpaper.length > PERSIST_LIMIT
        ? '取色完成 · 图片较大，刷新后需重新选择'
        : '取色完成 · 仅保存在本机，不会上传';
    } else {
      text = '仅在本机读取，不会上传';
    }
    ui.wallStatus.textContent = text;
    ui.wallStatus.classList.toggle('is-error', error);
  }

  function updateFontSample() {
    if (!ui || !draft) return;
    var sans = fontStack(draft.font, 'sans');
    var code = fontStack(draft.codeFont, 'code');
    if (ui.sample) ui.sample.style.fontFamily = sans;
    if (ui.codeSample) ui.codeSample.style.fontFamily = code;
    if (ui.fontPill) {
      var label = draft.font || draft.codeFont || '';
      ui.fontPill.textContent = label || '默认';
    }
  }

  function renderSliderUi() {
    if (!ui || !draft) return;
    if (ui.blur) {
      ui.blur.value = String(draft.blur);
      ui.blur.style.setProperty('--ow-orca-ui-fill', ((clamp(draft.blur, 0, 60) / 60) * 100).toFixed(1) + '%');
    }
    if (ui.blurValue) ui.blurValue.textContent = draft.blur + ' px';
    if (ui.opacity) {
      ui.opacity.value = String(draft.opacity);
      ui.opacity.style.setProperty('--ow-orca-ui-fill', clamp(draft.opacity, 0, 100) + '%');
    }
    if (ui.opacityValue) ui.opacityValue.textContent = draft.opacity + ' %';
  }

  function renderPalette(pal, tones, dark) {
    for (var r = 0; r < ROLE_KEYS.length; r++) {
      var role = ROLE_KEYS[r];
      var ramp = pal[role];
      var row = ui.swatches[role];
      if (!ramp || !row) continue;
      var meta = ROLE_META[role];
      var activeTone = tones[role];
      for (var i = 0; i < TONES.length; i++) {
        var tone = TONES[i];
        var btn = row[tone];
        if (!btn) continue;
        var hex = ramp.at(tone);
        if (btn.getAttribute('data-ow-orca-color') !== hex) {
          btn.style.backgroundColor = hex;
          btn.setAttribute('data-ow-orca-color', hex);
          btn.style.setProperty('--ow-orca-dot', contrastInk(hex));
          btn.setAttribute('aria-label', meta.en + ' · ' + meta.zh + ' 明度 ' + tone + ' · ' + hex);
        }
        var on = tone === activeTone;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    if (ui.legend) ui.legend.textContent = (dark ? '夜航' : '白昼') + '方案 · 明度 ' + tones.primary;
    if (ui.primaryDot) ui.primaryDot.style.backgroundColor = (draft && draft.primaryHex) ? draft.primaryHex : pal.primary.at(tones.primary);
    if (ui.primaryText) {
      if (draft && draft.wallpaper && draft.primaryHex) ui.primaryText.textContent = '壁纸主色 ' + draft.primaryHex.toUpperCase();
      else ui.primaryText.textContent = dark ? '预设 · 冰青' : '预设 · DeepSeek 蓝';
    }
  }

  function renderPanel() {
    if (!draft || !settingsEl || !ui) return;
    var dark = resolveDark(draft.mode);
    settingsEl.setAttribute('data-ow-orca-ui-mode', dark ? 'night' : 'day');
    var pal = buildPalette(activeBases(draft, dark));
    var tones = effectiveTones(draft, dark);
    var accent = pal.primary.at(tones.primary);
    var accentDeep = pal.primary.at(clamp(tones.primary - 10, 0, 100));
    settingsEl.style.setProperty('--ow-orca-ui-accent', accent);
    settingsEl.style.setProperty('--ow-orca-ui-accent-deep', accentDeep);
    settingsEl.style.setProperty('--ow-orca-ui-accent-ink', contrastInk(accent));
    settingsEl.style.setProperty('--ow-orca-ui-accent-soft', rgba(accent, 0.16));

    for (var m = 0; m < 3; m++) {
      var modeName = ['day', 'night', 'auto'][m];
      var modeBtn = ui.modeBtns[modeName];
      if (!modeBtn) continue;
      var on = draft.mode === modeName;
      modeBtn.classList.toggle('is-on', on);
      modeBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    var hasWall = !!(draft.wallpaper && /^data:image\//.test(draft.wallpaper));
    settingsEl.classList.toggle('ow-orca-has-wallpaper', hasWall);
    if (hasWall) settingsEl.style.setProperty('--ow-orca-ui-wallpaper', 'url("' + draft.wallpaper + '")');
    else settingsEl.style.removeProperty('--ow-orca-ui-wallpaper');
    if (ui.wallThumb) ui.wallThumb.style.backgroundImage = hasWall ? 'url("' + draft.wallpaper + '")' : '';
    if (ui.wallLabel) ui.wallLabel.textContent = hasWall ? '本地壁纸' : (dark ? '深海夜航' : '极地冰海');
    if (ui.wallClear) ui.wallClear.hidden = !hasWall;
    if (ui.pickChip) ui.pickChip.textContent = hasWall ? '取色完成' : '预设色板';
    renderWallStatus();
    renderPalette(pal, tones, dark);
    renderSliderUi();
    if (ui.font) ui.font.value = draft.font || '';
    if (ui.codeFont) ui.codeFont.value = draft.codeFont || '';
    if (ui.showThinking) ui.showThinking.checked = draft.showThinking === true;
    if (ui.showNames) ui.showNames.checked = draft.showNames === true;
    updateFontSample();
  }

  /* Live previews (draft edits are reverted on close unless applied). */
  function previewGlassVars() {
    if (!draft) return;
    setOwnedVar('--ow-orca-blur', draft.blur + 'px');
    setOwnedVar('--ow-orca-opacity', String(Math.round(draft.opacity) / 100));
  }

  function previewFontVars() {
    if (!draft) return;
    var sans = fontStack(draft.font, 'sans');
    setOwnedVar('--ow-orca-font', sans);
    setOwnedVar('--ow-font', sans);
    setOwnedVar('--ow-orca-code-font', fontStack(draft.codeFont, 'code'));
  }

  function previewChatDisplay() {
    if (!draft || !isDefaultTheme()) return;
    setChatDisplayAttrs(draft.showThinking === true, draft.showNames === true);
  }

  /* Mode changes get a live root preview (other draft palette/wallpaper
     changes stay in the panel until "应用外观"). */
  function previewModeChange() {
    if (!draft || !isDefaultTheme()) return;
    var dark = resolveDark(draft.mode);
    if (applied) {
      var previewState = cloneState(applied);
      previewState.mode = draft.mode;
      writeRootVars(buildVarMap(previewState, dark));
    }
    if (draft.mode === 'day' || draft.mode === 'night') docEl.setAttribute('data-ow-orca-mode', draft.mode);
    else removeModeAttr();
    previewGlassVars();
    previewFontVars();
  }

  function setWallpaperMessage(text, isError) {
    wallMsg = text || null;
    wallMsgError = !!isError;
    renderWallStatus();
  }

  function setWallpaperBusy(busy) {
    wallBusy = !!busy;
    if (ui && ui.wallPick) ui.wallPick.disabled = !!busy;
    if (ui && ui.wallClear) ui.wallClear.disabled = !!busy;
    renderWallStatus();
  }

  function handleWallpaperFile(file) {
    if (!file || wallBusy) return;
    if (file.type && !/^image\//.test(file.type)) {
      setWallpaperMessage('请选择图片文件（PNG / JPG / WebP）', true);
      return;
    }
    if (file.size && file.size > 25 * 1024 * 1024) {
      setWallpaperMessage('图片过大（超过 25MB），请换一张', true);
      return;
    }
    var seq = ++wallpaperSeq;
    wallMsg = null;
    wallMsgError = false;
    setWallpaperBusy(true);
    var reader = new FileReader();
    reader.onerror = function () {
      if (seq !== wallpaperSeq) return;
      setWallpaperBusy(false);
      setWallpaperMessage('无法读取这张图片，请换一张', true);
    };
    reader.onload = function () {
      if (seq !== wallpaperSeq) return;
      var img = new Image();
      img.onload = function () {
        if (seq !== wallpaperSeq) return;
        try {
          var rgb = extractDominantColor(img);
          if (!rgb) {
            setWallpaperBusy(false);
            setWallpaperMessage('图片中没有找到可用颜色，请换一张', true);
            return;
          }
          var built = buildBasesFromRgb(rgb);
          var dataUrl = compressWallpaper(img);
          if (!dataUrl) {
            setWallpaperBusy(false);
            setWallpaperMessage('图片处理失败，请换一张', true);
            return;
          }
          if (dataUrl.length > RUNTIME_WALLPAPER_LIMIT) {
            setWallpaperBusy(false);
            setWallpaperMessage('图片尺寸过大，请换一张更小的图片', true);
            return;
          }
          if (!panelOpen) return;
          draft.wallpaper = dataUrl;
          draft.wallpaperBases = built.bases;
          draft.primaryHex = built.primary;
          setWallpaperBusy(false);
          renderPanel();
          setStatus('壁纸取色完成，点击「应用外观」生效', false);
        } catch (e) {
          setWallpaperBusy(false);
          setWallpaperMessage('无法读取这张图片，请换一张', true);
        }
      };
      img.onerror = function () {
        if (seq !== wallpaperSeq) return;
        setWallpaperBusy(false);
        setWallpaperMessage('图片格式不受支持，请换一张', true);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  function clearWallpaperDraft() {
    if (!draft) return;
    wallpaperSeq++;
    draft.wallpaper = null;
    draft.wallpaperBases = null;
    draft.primaryHex = null;
    wallMsg = null;
    wallMsgError = false;
    setWallpaperBusy(false);
    renderPanel();
    setStatus('已恢复默认壁纸，点击「应用外观」生效', false);
  }

  function pickMode(mode) {
    if (!draft || !panelOpen) return;
    draft.mode = mode;
    renderPanel();
    previewModeChange();
    var labels = { day: '白昼', night: '夜航', auto: '自动' };
    setStatus('已预览「' + labels[mode] + '」模式，点击「应用外观」保存', false);
  }

  function pickTone(role, tone) {
    if (!draft || !panelOpen) return;
    var dark = resolveDark(draft.mode);
    var current = effectiveTones(draft, dark);
    var next = {};
    for (var i = 0; i < ROLE_KEYS.length; i++) next[ROLE_KEYS[i]] = current[ROLE_KEYS[i]];
    next[role] = tone;
    draft.toneAuto = false;
    draft.tones = next;
    renderPanel();
    setStatus('已选择 ' + ROLE_META[role].en + ' 明度 ' + tone + '，点击「应用外观」生效', false);
  }

  function syncFontDraftFromInputs() {
    if (!draft || !ui) return;
    if (ui.font) draft.font = sanitizeFontName(ui.font.value);
    if (ui.codeFont) draft.codeFont = sanitizeFontName(ui.codeFont.value);
  }

  function onFontInput() {
    if (!draft || !panelOpen) return;
    syncFontDraftFromInputs();
    updateFontSample();
    previewFontVars();
  }

  function applyDraft() {
    if (!draft) return;
    syncFontDraftFromInputs();
    if (ui && ui.blur) draft.blur = clamp(Math.round(Number(ui.blur.value) || 0), 0, 60);
    if (ui && ui.opacity) draft.opacity = clamp(Math.round(Number(ui.opacity.value) || 0), 0, 100);
    var state = cloneState(draft);
    applied = state;
    var saved = persistState(state);
    if (isDefaultTheme()) applyRootVars(state);
    draft = cloneState(state);
    if (panelOpen) renderPanel();
    if (saved.ok) {
      setStatus(saved.dropped ? '已应用外观 · 壁纸较大，仅本次生效' : '已应用外观', false);
    } else {
      setStatus('已应用外观，但无法保存到本机存储', true);
    }
  }

  function resetAppearance() {
    applied = null;
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    clearRootVars();
    removeModeAttr();
    clearChatDisplayAttrs();
    if (panelOpen) {
      wallpaperSeq++;
      draft = defaultState();
      wallBusy = false;
      wallMsg = null;
      wallMsgError = false;
      if (ui && ui.wallPick) ui.wallPick.disabled = false;
      if (ui && ui.wallClear) ui.wallClear.disabled = false;
      renderPanel();
      setStatus('已重置为默认外观', false);
    }
  }

  function restoreAfterClose() {
    if (!isDefaultTheme()) return;
    if (applied) applyRootVars(applied);
    else {
      clearRootVars();
      removeModeAttr();
      clearChatDisplayAttrs();
    }
  }

  function closePanelInternal(skipRestore) {
    if (!panelOpen) {
      if (settingsEl) settingsEl.hidden = true;
      return;
    }
    panelOpen = false;
    wallpaperSeq++;
    if (settingsEl) settingsEl.hidden = true;
    if (doc.body) doc.body.classList.remove('ow-orca-open');
    if (!skipRestore) restoreAfterClose();
    try {
      if (lastFocus && lastFocus !== doc.body && lastFocus.offsetParent !== null) lastFocus.focus({ preventScroll: true });
      else if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
    } catch (e) {}
    lastFocus = null;
  }

  function openPanel() {
    if (!isDefaultTheme() || !doc.body) return;
    ensureStyle();
    ensureSettingsRoot();
    ensureEntry();
    if (panelOpen) {
      renderPanel();
      return;
    }
    if (!settingsEl) return;

    /* Close the theme sheet first so it is not left behind this drawer. */
    var themePanel = doc.getElementById('ow-theme-panel');
    if (themePanel && !themePanel.hidden) {
      var themeClose = doc.getElementById('ow-theme-close');
      if (themeClose) {
        try { themeClose.click(); } catch (e) {}
      }
      if (!themePanel.hidden) {
        themePanel.hidden = true;
        var themeBackdrop = doc.getElementById('ow-theme-backdrop');
        if (themeBackdrop) themeBackdrop.hidden = true;
        doc.body.classList.remove('ow-theme-open');
      }
    }

    lastFocus = doc.activeElement;
    draft = applied ? cloneState(applied) : defaultState();
    wallMsg = null;
    wallMsgError = false;
    wallBusy = false;
    wallpaperSeq++;
    if (ui && ui.wallPick) ui.wallPick.disabled = false;
    if (ui && ui.wallClear) ui.wallClear.disabled = false;
    settingsEl.hidden = false;
    doc.body.classList.add('ow-orca-open');
    panelOpen = true;
    renderPanel();
    previewGlassVars();
    setStatus('', false);
    if (ui && ui.body) ui.body.scrollTop = 0;
    try {
      if (ui && ui.back) ui.back.focus({ preventScroll: true });
    } catch (e2) {
      try { if (ui && ui.back) ui.back.focus(); } catch (e3) {}
    }
  }

  function trapPanelFocus(event) {
    var nodes = settingsEl.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    var focusable = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.disabled || el.hidden || el.tabIndex < 0 || el.getAttribute('aria-hidden') === 'true') continue;
      if (el.offsetParent === null) continue;
      focusable.push(el);
    }
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var active = doc.activeElement;
    if (event.shiftKey) {
      if (active === first || !settingsEl.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !settingsEl.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function onPanelKeydown(event) {
    if (event.key === 'Escape' || event.key === 'Esc') {
      event.preventDefault();
      event.stopPropagation();
      closePanelInternal(false);
      return;
    }
    if (event.key === 'Tab') trapPanelFocus(event);
  }

  function bindPanelEvents() {
    if (!settingsEl || !ui || settingsEl.__owOrcaBound) return;
    settingsEl.__owOrcaBound = true;

    ui.back.addEventListener('click', function () { closePanelInternal(false); });
    ui.close.addEventListener('click', function () { closePanelInternal(false); });
    ui.apply.addEventListener('click', applyDraft);
    ui.reset.addEventListener('click', resetAppearance);

    (function () {
      var names = ['day', 'night', 'auto'];
      for (var i = 0; i < names.length; i++) {
        (function (mode) {
          var btn = ui.modeBtns[mode];
          if (btn) btn.addEventListener('click', function () { pickMode(mode); });
        })(names[i]);
      }
    })();

    ui.palette.addEventListener('click', function (event) {
      var sw = closestEl(event.target, '.ow-orca-swatch');
      if (!sw) return;
      var role = sw.getAttribute('data-ow-orca-role');
      var tone = Number(sw.getAttribute('data-ow-orca-tone'));
      if (role && TONES.indexOf(tone) >= 0) pickTone(role, tone);
    });

    ui.wallPick.addEventListener('click', function () {
      if (ui.wallInput) {
        try { ui.wallInput.click(); } catch (e) {}
      }
    });
    ui.wallInput.addEventListener('change', function () {
      var input = ui.wallInput;
      var file = input && input.files && input.files[0];
      if (!file) return;
      try { input.value = ''; } catch (e) {}
      handleWallpaperFile(file);
    });
    ui.wallClear.addEventListener('click', clearWallpaperDraft);

    ui.blur.addEventListener('input', function () {
      if (!draft || !panelOpen) return;
      draft.blur = clamp(Math.round(Number(ui.blur.value) || 0), 0, 60);
      previewGlassVars();
      renderSliderUi();
    });
    ui.opacity.addEventListener('input', function () {
      if (!draft || !panelOpen) return;
      draft.opacity = clamp(Math.round(Number(ui.opacity.value) || 0), 0, 100);
      previewGlassVars();
      renderSliderUi();
    });
    ui.font.addEventListener('input', onFontInput);
    ui.codeFont.addEventListener('input', onFontInput);
    function onChatToggle() {
      if (!draft || !panelOpen) return;
      draft.showThinking = !!(ui.showThinking && ui.showThinking.checked);
      draft.showNames = !!(ui.showNames && ui.showNames.checked);
      previewChatDisplay();
      setStatus('已修改聊天显示，点击「应用外观」生效', false);
    }
    if (ui.showThinking) ui.showThinking.addEventListener('change', onChatToggle);
    if (ui.showNames) ui.showNames.addEventListener('change', onChatToggle);
    settingsEl.addEventListener('keydown', onPanelKeydown);
  }

  var docClickBound = false;
  function onDocumentClick(event) {
    var entry = closestEl(event.target, '#ow-orca-entry');
    if (!entry) return;
    event.preventDefault();
    openPanel();
  }

  function ensureGlobalClickBinding() {
    if (docClickBound) return;
    docClickBound = true;
    doc.addEventListener('click', onDocumentClick, false);
  }

  function syncThemeState(force) {
    ensureEntry();
    var def = isDefaultTheme();
    if (!force && lastThemeDefault === def) return;
    lastThemeDefault = def;
    updateEntryVisibility(def);
    if (!def) {
      if (panelOpen) closePanelInternal(true);
      clearRootVars();
      removeModeAttr();
      clearChatDisplayAttrs();
      return;
    }
    if (applied) applyRootVars(applied);
    else {
      clearRootVars();
      removeModeAttr();
      clearChatDisplayAttrs();
    }
    if (panelOpen && draft && (applied || !isPristineDraft())) {
      /* Put the draft's live previews back after a root re-apply. */
      previewModeChange();
    }
  }

  function autoDarkNow() {
    return modePrefersDark('auto');
  }

  function handleAutoSchemeMaybeChanged() {
    var now = autoDarkNow();
    if (lastAutoDark === now) return;
    var first = lastAutoDark === null;
    lastAutoDark = now;
    if (first) return;
    if (isDefaultTheme() && applied) {
      applyRootVars(applied);
      if (panelOpen) previewModeChange();
    }
    if (panelOpen) {
      renderPanel();
      if (applied || !isPristineDraft()) {
        previewGlassVars();
        previewFontVars();
      }
    }
  }

  function scheduleCheck() {
    if (checkScheduled) return;
    checkScheduled = true;
    var run = function () {
      checkScheduled = false;
      ensureEntry();
      ensureSettingsRoot();
      syncThemeState(false);
      handleAutoSchemeMaybeChanged();
    };
    try {
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run);
      else window.setTimeout(run, 30);
    } catch (e) {
      window.setTimeout(run, 30);
    }
  }

  function startWatchers() {
    if (started) return;
    started = true;
    ensureGlobalClickBinding();
    if (typeof window.MutationObserver === 'function') {
      try {
        var mo = new window.MutationObserver(scheduleCheck);
        mo.observe(docEl, {
          attributes: true,
          attributeFilter: ['data-ohwhale-theme', 'data-ohwhale-mode'],
          childList: true,
          subtree: true
        });
      } catch (e) {}
    }
    doc.addEventListener('ohwhale:themechange', function () {
      ensureEntry();
      syncThemeState(true);
      handleAutoSchemeMaybeChanged();
    });
    try {
      if (window.matchMedia) {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var onScheme = function () { handleAutoSchemeMaybeChanged(); if (panelOpen) renderPanel(); };
        if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', onScheme);
        else if (mq && typeof mq.addListener === 'function') mq.addListener(onScheme);
      }
    } catch (e2) {}
    window.setInterval(function () {
      ensureEntry();
      ensureSettingsRoot();
      syncThemeState(false);
      handleAutoSchemeMaybeChanged();
    }, 1200);
  }

  function getPublicState() {
    if (!applied) return null;
    var dark = resolveDark(applied.mode);
    var bases = activeBases(applied, dark);
    var pal = buildPalette(bases);
    var tones = effectiveTones(applied, dark);
    var rows = {};
    for (var r = 0; r < ROLE_KEYS.length; r++) {
      var role = ROLE_KEYS[r];
      var arr = [];
      for (var t = 0; t < TONES.length; t++) arr.push(pal[role].at(TONES[t]));
      rows[role] = arr;
    }
    return {
      mode: applied.mode,
      blur: applied.blur,
      opacity: applied.opacity,
      font: applied.font,
      codeFont: applied.codeFont,
      hasWallpaper: !!applied.wallpaper,
      primaryHex: applied.primaryHex,
      toneAuto: applied.toneAuto,
      tones: tones,
      showThinking: applied.showThinking === true,
      showNames: applied.showNames === true,
      dark: dark,
      bases: bases,
      rows: rows
    };
  }

  function init() {
    if (!doc.body) return;
    ensureStyle();
    ensureSettingsRoot();
    applied = readSaved();
    startWatchers();
    lastAutoDark = autoDarkNow();
    syncThemeState(true);
  }

  window.OhWhaleOrcaAppearance = {
    __installed: true,
    version: SETTINGS_VERSION,
    storageKey: STORAGE_KEY,
    open: openPanel,
    close: function () { closePanelInternal(false); },
    reset: resetAppearance,
    getState: getPublicState,
    refresh: function () { syncThemeState(true); }
  };

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
