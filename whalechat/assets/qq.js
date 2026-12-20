/*
 * 哦鲸鲸 (Oh Whale) v11.58.0 — injected mobile companion skin.
 *
 * The console keeps owning the WhaleLife WebSocket, sessions and history.
 * This layer adds the blue/white glass UI, the QQ-style persona
 * chooser, and the long-press action sheet. Persona switching uses the same
 * /api/model-config endpoint as the console's "use configuration" page, so
 * the active persona stays in sync with the web console.
 */
(function () {
  'use strict';

  var VERSION = '11.58.0';
  var APP_NAME = '哦鲸鲸';
  var SCREEN_KEY = 'ohwhale.screen.v114514';
  var SWITCH_KEY = 'ohwhale.switched.v114514';
  var HINT_KEY = 'ohwhale.personaHints.v1';
  var PROFILE_KEY = 'ohwhale.profile.v1';
  var PERSONA_AVATAR_KEY = 'ohwhale.personaAvatars.v1';
  var RELOAD_FLAG_KEY = 'ohwhale.justLoggedInAccount';
  var JUST_SIGNED_KEY = 'ohwhale.justSignedInOnce';
  var PENDING_FORWARD_KEY = 'ohwhale.pendingForward';
  var PENDING_FORWARD_TIMEOUT = 15000;
  var THEME_BOOT_TIMEOUT = 800;
  var SWITCH_VEIL_MIN_MS = 1000;
  var THEME_DEFAULT_CHROME_LIGHT = {
    statusBar: '#EFFAFF',
    coverBackground: '#DFF5FC',
    coverAccent: '#0C6F8C'
  };
  var THEME_DEFAULT_CHROME_DARK = {
    statusBar: '#04131E',
    coverBackground: '#082332',
    coverAccent: '#8BE2F8'
  };
  function orcaForcedMode() {
    try {
      var root = document.documentElement;
      var mode = root && root.getAttribute ? root.getAttribute('data-ow-orca-mode') : '';
      if (mode === 'day') return 'light';
      if (mode === 'night') return 'dark';
    } catch (e) {}
    return '';
  }
  function isDarkColorScheme() {
    var forced = orcaForcedMode();
    if (forced) return forced === 'dark';
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }
  function defaultChromeForMode() {
    return isDarkColorScheme() ? THEME_DEFAULT_CHROME_DARK : THEME_DEFAULT_CHROME_LIGHT;
  }
  var MIN_OPEN = '【哦鲸鲸·极简指令】';
  var MIN_CLOSE = '【/哦鲸鲸·极简指令】';
  // 极简规则由 minimal-chat 插件的 context provider 注入模型上下文，不再拼进
  // WebSocket 的用户消息文本（否则会落库并显示在用户气泡里）。旧版本写入的
  // 带标记消息仍由下面的 stripMinimal* 逻辑在展示时剥掉。
  // Cloud TTS gateway contract:
  //   POST /api/tts/synthesize  { text, voice, format } -> audio/mpeg | audio/wav
  var TTS_ENDPOINT = '/api/tts/synthesize';
  // Cloud TTS audio lives only in this WebView's memory: no localStorage,
  // sessionStorage, IndexedDB, chat state or memory files. URLs are revoked
  // when replaced, when switching session/page or when the page unloads.
  var TTS_MAX_AUDIO_BYTES = 15 * 1024 * 1024;
  var ttsCache = Object.create(null);
  var ttsPending = Object.create(null);
  var ttsAudio = null;
  var ttsAudioKey = '';
  var ttsPlayingKey = '';
  var ttsPausedKey = '';
  var ttsEpoch = 0;
  var ttsScope = '';
  var ttsChatActive = false;
  // DeepSeek account: native WhaleLife service (not a plugin). The provider id
  // in model configurations is still "deepseek-account" for compatibility.
  var DS_PLUGIN_ID = 'deepseek-account';
  var DS_BASE = '/api/deepseek-account';
  var DS_STATUS_ENDPOINT = DS_BASE + '/status';
  var DS_AUTH_START_ENDPOINT = DS_BASE + '/auth/start';
  var DS_AUTH_CANCEL_ENDPOINT = DS_BASE + '/auth/cancel';
  var DS_REFRESH_ENDPOINT = DS_BASE + '/refresh';
  var DS_LOGOUT_ENDPOINT = DS_BASE + '/logout';
  // Minimal-chat is a regular (non-builtin) WhaleLife plugin. The chat header
  // switch stops/starts it through /api/plugin instead of a localStorage flag.
  var MINIMAL_PLUGIN_ID = 'minimal-chat';
  // Composer chips. Both are per-conversation switches stored in localStorage
  // and exposed to core/ui/app.js through <html data-ow-*> attributes.
  var DEEP_THINKING_PLUGIN_ID = 'deep-thinking';
  var WEB_SEARCH_PLUGIN_IDS = { surf: true, 'search-engine': true };
  var DEEP_THINKING_KEY_PREFIX = 'ohwhale.deepThinking.';
  var WEB_SEARCH_KEY_PREFIX = 'ohwhale.webSearch.';
  var COMPOSER_DEFAULT_SESSION = 'default';
  // Segmented-expression marker. The server keeps the marker in history; only
  // the App presentation layer splits the assistant bubble into segments.
  var OW_SEG_MARKER = '[[OW_SEG]]';
  // While streaming, complete markers are replaced by an invisible separator
  // (not deleted) so the final done-state can still split the bubble. Core
  // used to rebuild the whole list after done, but now finalizes in place;
  // deleting the markers here made splits wait for a manual refresh.
  var OW_SEG_STREAM_SEP = '\u2063';
  var OW_SEG_SKIP_TAGS = {
    PRE: true, CODE: true, TABLE: true, UL: true, OL: true, LI: true,
    DETAILS: true, SUMMARY: true, SCRIPT: true, STYLE: true, TEXTAREA: true,
    SVG: true, MATH: true
  };
  var DS_DEFAULT_TOP_UP = 'https://platform.deepseek.com/top_up';
  var DS_FALLBACK_MODELS = [
    { id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash' },
    { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' }
  ];
  var MODEL_ROLE_KEYS = ['chat', 'embedding', 'rerank', 'image', 'stt', 'tts'];
  var REFRESH_SPIN_MS = 1000;

  if (window.__ohWhaleController) {
    try {
      window.__ohWhaleController.remount();
    } catch (e) {}
    return;
  }

  var doc = document;
  // DeepSeek 官方鲸鱼标识：与 DSH FishLogo.tsx 的 FISH_LOGO_PATH 保持一致。
  var FISH_LOGO_PATH = 'M22.9168 1.43018C22.6713 1.31018 22.5658 1.53918 22.4223 1.65519C22.3733 1.69269 22.3318 1.74169 22.2903 1.78669C21.9317 2.1697 21.5127 2.42121 20.9657 2.39121C20.1657 2.34621 19.4827 2.59771 18.8787 3.20973C18.7502 2.45521 18.3236 2.0047 17.6746 1.71569C17.3351 1.56568 16.9916 1.41518 16.7536 1.08867C16.5876 0.856163 16.5421 0.597155 16.4591 0.341647C16.4061 0.187643 16.3536 0.0301382 16.1761 0.00363739C15.9836 -0.0263635 15.9081 0.135141 15.8326 0.270145C15.5306 0.822162 15.4136 1.43018 15.4251 2.0462C15.4516 3.43174 16.0366 4.53527 17.1991 5.3203C17.3311 5.4103 17.3651 5.5003 17.3236 5.63181C17.2441 5.90231 17.1501 6.16482 17.0671 6.43533C17.0141 6.60784 16.9351 6.64584 16.7501 6.57033C16.1121 6.30383 15.5611 5.90931 15.074 5.4328C14.2475 4.63328 13.5 3.75075 12.568 3.05973C12.349 2.89822 12.13 2.74822 11.9034 2.60522C10.9524 1.68169 12.028 0.923165 12.277 0.833162C12.5375 0.739159 12.3675 0.41615 11.5259 0.42015C10.6844 0.42365 9.91439 0.705658 8.93286 1.08117C8.78935 1.13767 8.63835 1.17867 8.48384 1.21267C7.59332 1.04367 6.66829 1.00617 5.70226 1.11517C3.88321 1.31768 2.43016 2.1777 1.36213 3.64575C0.0790928 5.4103 -0.222916 7.41536 0.146595 9.50642C0.535106 11.7105 1.66014 13.535 3.38869 14.9616C5.18125 16.4406 7.24581 17.1657 9.60138 17.0266C11.0319 16.9441 12.6245 16.7526 14.421 15.2321C14.874 15.4576 15.3496 15.5476 16.1381 15.6151C16.7456 15.6716 17.3306 15.5851 17.7836 15.4911C18.4931 15.3411 18.4441 14.6841 18.1876 14.5636C16.1081 13.595 16.5646 13.9891 16.1496 13.67C17.2061 12.42 18.8202 10.1979 19.3182 7.17235C19.3672 6.83834 19.4297 6.36783 19.4222 6.09732C19.4182 5.93231 19.4562 5.86831 19.6447 5.84931C20.1657 5.78931 20.6712 5.64681 21.1357 5.3913C22.4833 4.65528 23.0268 3.44624 23.1548 1.9972C23.1738 1.77569 23.1508 1.54668 22.9168 1.43018ZM11.1749 14.4736C9.15936 12.889 8.18184 12.3675 7.77832 12.39C7.40081 12.4125 7.46881 12.8445 7.55182 13.126C7.63882 13.404 7.75182 13.5955 7.91033 13.8396C8.01983 14.0011 8.09533 14.2411 7.80083 14.4216C7.15181 14.8231 6.02327 14.2866 5.97027 14.2601C4.65673 13.4865 3.5587 12.4655 2.78467 11.069C2.03715 9.72493 1.60314 8.28289 1.53164 6.74384C1.51264 6.37233 1.62214 6.24082 1.99215 6.17332C2.47916 6.08332 2.98118 6.06432 3.46769 6.13582C5.52476 6.43633 7.27581 7.35586 8.74385 8.8129C9.58188 9.64243 10.2159 10.634 10.8689 11.6025C11.5634 12.631 12.3105 13.611 13.262 14.4146C13.598 14.6961 13.866 14.9101 14.1225 15.0681C13.349 15.1546 12.058 15.1731 11.1749 14.4746L11.1749 14.4736ZM12.141 8.25988C12.141 8.09488 12.273 7.96338 12.439 7.96338C12.4765 7.96338 12.5105 7.97088 12.541 7.98188C12.5825 7.99688 12.6205 8.01938 12.6505 8.05338C12.7035 8.10588 12.7335 8.18088 12.7335 8.25988C12.7335 8.42489 12.6015 8.55639 12.4355 8.55639C12.2695 8.55639 12.141 8.42489 12.141 8.25988ZM15.1415 9.79893C14.949 9.87793 14.7565 9.94544 14.5715 9.95294C14.2845 9.96794 13.9715 9.85143 13.8015 9.70893C13.5375 9.48742 13.3485 9.36342 13.2695 8.97691C13.2355 8.8119 13.2545 8.55639 13.2845 8.40989C13.3525 8.09438 13.277 7.89187 13.0545 7.70787C12.8735 7.55786 12.643 7.51636 12.39 7.51636C12.2955 7.51636 12.209 7.47486 12.1445 7.44136C12.039 7.38886 11.9519 7.25735 12.035 7.09585C12.0615 7.04335 12.19 6.91584 12.22 6.89334C12.5635 6.69784 12.9595 6.76184 13.326 6.90834C13.6655 7.04735 13.9225 7.30236 14.292 7.66287C14.6695 8.09838 14.7375 8.21838 14.9525 8.54539C15.1225 8.8009 15.277 9.06341 15.3831 9.36392C15.4471 9.55142 15.3641 9.70493 15.1415 9.79893Z';
  var FISH_LOGO_VIEWBOX = '0 0 23.16 17.04';
  var WHALE_GRAPHIC =
    '<path d="' + FISH_LOGO_PATH + '" fill="currentColor"/>';
  var WHALE_MARK =
    '<svg viewBox="' + FISH_LOGO_VIEWBOX + '" fill="none" aria-hidden="true" focusable="false">' + WHALE_GRAPHIC + '</svg>';

  var ICONS = {
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5M6.2 7.8A7.5 7.5 0 0 1 19.5 9M4.5 15A7.5 7.5 0 0 0 17.8 16.2"/>',
    back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20v-1.5A5.5 5.5 0 0 1 8.3 13h1.4a5.5 5.5 0 0 1 5.5 5.5V20M16 5.2a3.2 3.2 0 0 1 0 5.9M17.6 13.4a5 5 0 0 1 3.6 4.8V20"/>',
    volume: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2"/>',
    copy: '<rect x="8" y="8" width="11" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v9A2.5 2.5 0 0 0 6.5 18H8"/>',
    spark: '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/>',
    wave: '<path d="M3 9c2.2-2.2 4.3-2.2 6.5 0s4.3 2.2 6.5 0 4.3-2.2 6.5 0M3 15c2.2-2.2 4.3-2.2 6.5 0s4.3 2.2 6.5 0 4.3-2.2 6.5 0"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .8-7.9A6 6 0 0 0 6.1 9.2 4.4 4.4 0 0 0 7 18Z"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="8.6" cy="9.4" r="1.4"/><path d="m4.5 17 4.6-4.4 3.2 3 2.3-2.1 4.9 4.2"/>',
    download: '<path d="M12 3v12m0 0 4.2-4.2M12 15l-4.2-4.2M4 19.5h16"/>',
    book: '<path d="M5 4.5h10.5A2.5 2.5 0 0 1 18 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z"/><path d="M5 17a2.5 2.5 0 0 1 2.5-2.5H18"/>',
    camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1-1.6h6.6l1 1.6h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8Z"/><circle cx="12" cy="12.5" r="3.2"/>',
    puzzle: '<path d="M8 3h3v3a2 2 0 1 0 4 0V3h4a2 2 0 0 1 2 2v4h-3a2 2 0 1 0 0 4h3v6a2 2 0 0 1-2 2h-5v-3a2 2 0 1 0-4 0v3H5a2 2 0 0 1-2-2v-5h3a2 2 0 1 0 0-4H3V5a2 2 0 0 1 2-2z"/>',
    forward: '<path d="M14 5l7 7-7 7M21 12H8a5 5 0 0 0-5 5v2"/>',
    share: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 10.7 7.2-4.2M8.4 13.3l7.2 4.2"/>',
    atom: '<circle cx="12" cy="12" r="1"/><path d="M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z"/><path d="M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.6a2 2 0 0 0 1.5-3.3 1.7 1.7 0 0 1 1.3-2.8h1.6a2 2 0 0 0 2-2A9 9 0 0 0 12 3Z"/><circle cx="7.4" cy="12" r="1"/><circle cx="10" cy="8" r="1"/><circle cx="14.5" cy="7.5" r="1"/><circle cx="17" cy="11" r="1"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8Z"/>'
  };

  function ico(name, cls) {
    return '<svg class="ow-svg' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.spark) + '</svg>';
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function $(id) {
    return doc.getElementById(id);
  }

  function trim(value) {
    return String(value == null ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function closest(node, selector) {
    while (node && node !== doc) {
      if (node.nodeType === 1) {
        var fn = node.matches || node.webkitMatchesSelector || node.msMatchesSelector;
        if (fn && fn.call(node, selector)) return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function initialOf(name) {
    var value = trim(name) || '鲸';
    try {
      return Array.from(value)[0];
    } catch (e) {
      return value.charAt(0);
    }
  }

  function tintOf(persona) {
    var source = String((persona && (persona.id || persona.name)) || 'whale');
    var sum = 0;
    for (var i = 0; i < source.length; i++) sum += source.charCodeAt(i);
    return sum % 6;
  }

  var fallbackStore = {};
  function storeGet(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (e) {
      return fallbackStore[key] || null;
    }
  }
  function storeSet(key, value) {
    fallbackStore[key] = value;
    try {
      window.sessionStorage.setItem(key, value);
    } catch (e) {}
  }
  function storeRemove(key) {
    delete fallbackStore[key];
    try {
      window.sessionStorage.removeItem(key);
    } catch (e) {}
  }

  function prefGet(key, fallback) {
    try {
      var value = window.localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }
  function prefSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {}
  }

  function readPersonaHints() {
    try {
      var raw = storeGet(HINT_KEY);
      var value = raw ? JSON.parse(raw) : {};
      if (!value || typeof value !== 'object' || Object.prototype.toString.call(value) === '[object Array]') return {};
      return value;
    } catch (e) {
      return {};
    }
  }

  function savePersonaHint(personaId, sessionId) {
    if (!personaId || !sessionId) return;
    state.personaHints[personaId] = sessionId;
    try {
      storeSet(HINT_KEY, JSON.stringify(state.personaHints));
    } catch (e) {}
  }

  function readProfile() {
    try {
      var raw = prefGet(PROFILE_KEY, '');
      var value = raw ? JSON.parse(raw) : {};
      var avatar = value && typeof value.avatar === 'string' ? value.avatar : '';
      if (avatar.indexOf('data:image/') !== 0 || avatar.length > 1200000) avatar = '';
      return { avatar: avatar };
    } catch (e) {
      return { avatar: '' };
    }
  }

  function writeProfile(profile) {
    try {
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ avatar: (profile && profile.avatar) || '' }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function readPersonaAvatars() {
    try {
      var raw = prefGet(PERSONA_AVATAR_KEY, '');
      var value = raw ? JSON.parse(raw) : {};
      var result = {};
      if (!value || typeof value !== 'object' || Object.prototype.toString.call(value) === '[object Array]') return result;
      for (var key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        var avatar = value[key];
        if (typeof avatar !== 'string' || avatar.indexOf('data:image/') !== 0 || avatar.length > 1200000) continue;
        result[String(key)] = avatar;
      }
      return result;
    } catch (e) {
      return {};
    }
  }

  function writePersonaAvatars(map) {
    try {
      window.localStorage.setItem(PERSONA_AVATAR_KEY, JSON.stringify(map || {}));
      return true;
    } catch (e) {
      return false;
    }
  }

  function fetchJson(url, options) {
    var init = options || {};
    init.credentials = 'same-origin';
    init.cache = 'no-store';
    if (!init.headers) init.headers = {};
    return fetch(url, init).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (e) {}
        if (!response.ok) {
          var message = (data && data.error) || ('请求失败（' + response.status + '）');
          var error = new Error(message);
          error.status = response.status;
          throw error;
        }
        return data;
      });
    });
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function listTime(iso) {
    if (!iso) return '';
    var date = new Date(iso);
    if (!date || isNaN(date.getTime())) return '';
    var now = new Date();
    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
      return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    }
    if (date.getFullYear() === now.getFullYear()) {
      return pad2(date.getMonth() + 1) + '/' + pad2(date.getDate());
    }
    return String(date.getFullYear()).slice(2) + '/' + pad2(date.getMonth() + 1) + '/' + pad2(date.getDate());
  }

  function catalogItems(catalog) {
    if (!catalog || !catalog.sessions) return [];
    if (Object.prototype.toString.call(catalog.sessions) === '[object Array]') return catalog.sessions;
    return Array.isArray(catalog.sessions.items) ? catalog.sessions.items : [];
  }

  function fetchAllSessions() {
    function attempt(limit) {
      return fetchJson('/api/memory?limit=' + limit + '&offset=0').then(function (first) {
        var items = catalogItems(first);
        var total = first && first.sessions && Number(first.sessions.total);
        if (!total) total = items.length;
        var pageSize = first && first.sessions && Number(first.sessions.limit);
        if (!pageSize || pageSize < 1) pageSize = limit;
        var pages = Math.min(10, Math.ceil(total / pageSize));
        var chain = Promise.resolve();
        for (var page = 1; page < pages; page++) {
          (function (offset) {
            chain = chain.then(function () {
              return fetchJson('/api/memory?limit=' + pageSize + '&offset=' + offset).then(function (next) {
                items = items.concat(catalogItems(next));
              }, function () {});
            });
          })(page * pageSize);
        }
        return chain.then(function () { return items; });
      });
    }
    return attempt(200).then(function (items) { return items; }, function () {
      return attempt(100).then(function (items) { return items; }, function () {
        return fetchJson('/api/memory').then(catalogItems);
      });
    });
  }

  function fetchCurrentSessionId() {
    return fetchJson('/api/session/current').then(function (value) {
      return value && value.id ? String(value.id) : '';
    }, function () {
      return state.currentSessionId || '';
    });
  }

  function catalogPersonaId(item, personasRaw) {
    var lp = item && item.last_persona;
    if (!lp) return '';
    var i;
    if (lp.id) {
      for (i = 0; i < personasRaw.length; i++) {
        if (String(personasRaw[i].id) === String(lp.id)) return String(personasRaw[i].id);
      }
    }
    if (lp.name) {
      for (i = 0; i < personasRaw.length; i++) {
        if (String(personasRaw[i].name || personasRaw[i].id) === String(lp.name)) return String(personasRaw[i].id);
      }
    }
    return '';
  }

  function buildHistoryMap(items, personasRaw) {
    var map = {};
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var pid = catalogPersonaId(item, personasRaw);
      if (!pid) continue;
      var ts = Date.parse(item.updated_at || '') || 0;
      if (!map[pid] || ts > map[pid].ts) {
        map[pid] = {
          id: String(item.id),
          name: item.name ? String(item.name) : '',
          updatedAt: item.updated_at || '',
          ts: ts
        };
      }
    }
    return map;
  }

  function pickSessionForPersona(personaId, items, personasRaw) {
    var best = null;
    for (var i = 0; i < items.length; i++) {
      if (catalogPersonaId(items[i], personasRaw) !== personaId) continue;
      var ts = Date.parse(items[i].updated_at || '') || 0;
      if (!best || ts > best.ts) {
        best = { id: String(items[i].id), name: items[i].name ? String(items[i].name) : '', updatedAt: items[i].updated_at || '', ts: ts };
      }
    }
    return best;
  }

  function personaNameIn(personaId, personasRaw) {
    for (var i = 0; i < personasRaw.length; i++) {
      if (String(personasRaw[i].id) === personaId) return String(personasRaw[i].name || personasRaw[i].id);
    }
    return '';
  }

  function sessionMatchesPersona(sessionId, personaId, personaName) {
    return fetchJson('/api/session?id=' + encodeURIComponent(sessionId) + '&limit=500').then(function (page) {
      var rows = Object.prototype.toString.call(page) === '[object Array]' ? page : ((page && page.items) || []);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (!row || row.type !== 'message') continue;
        if (row.persona_id && String(row.persona_id) === personaId) return true;
        if (!row.persona_id && personaName && row.persona_name === personaName) return true;
      }
      return false;
    }, function () {
      return false;
    });
  }

  // Some users keep one shared session and switch personas inside it. In that
  // case no session "ends" with the requested persona, so scan recent sessions
  // for any turn belonging to that persona before creating a brand-new session.
  function findSessionContainingPersona(personaId, personasRaw, items, currentId) {
    if (!Array.isArray(items) || !items.length) return Promise.resolve('');
    var name = personaNameIn(personaId, personasRaw);
    var sorted = items.slice(0).sort(function (a, b) {
      var ta = Date.parse(a.updated_at || '') || 0;
      var tb = Date.parse(b.updated_at || '') || 0;
      return tb - ta;
    });
    if (currentId) {
      for (var c = 0; c < sorted.length; c++) {
        if (String(sorted[c].id) === currentId) {
          var current = sorted.splice(c, 1)[0];
          sorted.unshift(current);
          break;
        }
      }
    }
    var limit = Math.min(sorted.length, 20);
    var chain = Promise.resolve('');
    for (var i = 0; i < limit; i++) {
      (function (item) {
        chain = chain.then(function (found) {
          if (found) return found;
          return sessionMatchesPersona(String(item.id), personaId, name).then(function (ok) {
            return ok ? String(item.id) : '';
          });
        });
      })(sorted[i]);
    }
    return chain;
  }

  function sessionHasMessages(id) {
    if (!id) return Promise.resolve(false);
    return fetchJson('/api/session?id=' + encodeURIComponent(id) + '&limit=20').then(function (page) {
      var rows = page && Array.isArray(page.items) ? page.items : [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].type === 'message') return true;
      }
      return false;
    }, function () {
      return true;
    });
  }

  function isChatBusy() {
    if (doc.querySelector('.message[data-streaming="1"]')) return true;
    var send = $('send');
    if (send && trim(send.textContent || '').indexOf('补充') >= 0) return true;
    return false;
  }

  function saveActivePersona(cfg, personaId) {
    var personas = Array.isArray(cfg.personas) ? cfg.personas : [];
    var personaModels = {};
    var exists = false;
    for (var i = 0; i < personas.length; i++) {
      var p = personas[i];
      if (!p || !p.id) continue;
      if (String(p.id) === personaId) exists = true;
      personaModels[String(p.id)] = p.model || null;
    }
    if (!exists) return Promise.reject(new Error('该人格已不在配置中'));
    return fetchJson('/api/model-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: cfg.revision,
        timezone: cfg.timezone,
        providers: cfg.providers,
        models: cfg.models,
        bindings: cfg.bindings,
        personaModels: personaModels,
        activePersona: personaId
      })
    });
  }

  function useSessionOnServer(sessionId) {
    return fetchJson('/api/session/current', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sessionId })
    });
  }

  var state = {
    root: null,
    refs: {},
    booted: false,
    globalBound: false,
    screen: 'picker',
    personas: [],
    activeId: '',
    activeName: '',
    sessions: [],
    historyByPersona: {},
    personaHints: readPersonaHints(),
    currentSessionId: '',
    currentSessionPersonaId: '',
    catalogOk: false,
    config: null,
    status: null,
    loaded: false,
    loading: false,
    loadError: '',
    lastLoad: 0,
    switchingId: '',
    switchVeilShownAt: 0,
    search: '',
    sheetOpen: false,
    profileOpen: false,
    sponsorOpen: false,
    themePanelOpen: false,
    profile: readProfile(),
    personaAvatars: readPersonaAvatars(),
    avatarPersonaId: '',
    refreshSpinTimer: null,
    refreshSpinUntil: 0,
    sheetText: '',
    sheetSender: '',
    sheetMessage: null,
    sheetAnchorX: 0,
    sheetAnchorY: 0,
    sheetReturnFocus: null,
    forwardPanelOpen: false,
    forwardWatchTimer: null,
    press: null,
    longPressTriggered: false,
    blockNextClick: false,
    toastTimer: null,
    minimalActive: false,
    minimalPluginPresent: false,
    minimalPluginStatus: '',
    minimalBusy: false,
    minimalFetching: null,
    minimalBootChecked: false,
    lastMinimalRefreshAt: 0,
    deepThinkingPluginPresent: false,
    deepThinkingPluginActive: false,
    webSearchPluginPresent: false,
    webSearchPluginActive: false,
    lastComposerModelRefreshAt: 0,
    composerModelFetching: null,
    extensionObserver: null,
    extensionObserved: null,
    messageObserver: null,
    observedBox: null,
    observedForm: null,
    chatDomObserver: null,
    rehydrateQueued: false,
    rehydratingChat: false,
    stripQueued: false,
    consoleMode: false,
    // DeepSeek account panel + auto model configuration.
    accountOpen: false,
    accountSig: '',
    loginGateChecked: false,
    loginGatePanel: false,
    ds: {
      loaded: false,
      missing: false,
      signedIn: false,
      wasSignedIn: null,
      justSignedIn: false,
      status: null,
      busy: '',
      actionError: '',
      loginPending: false,
      pending: false,
      authStartedAt: 0,
      ensureSig: '',
      ensureFailed: false,
      loadError: ''
    },
    dsFetching: false,
    dsRefetch: null,
    dsBootChecked: false,
    accountPollTimer: null,
    loginWatchTimer: null,
    loginWatchCount: 0,
    lastStatusRefreshAt: 0,
    ensureModelBusy: null,
    ensureModelQueued: false,
    reloadScheduled: false,
    reloadPersonasAfterLoad: false,
    pageReadySent: '',
    themeBootStarted: false,
    themeBootDone: false,
    themeBootTimer: null,
    pageReadyWaiting: false,
    theme: {
      activeId: 'default',
      serverActive: 'default',
      items: [],
      runtime: {},
      runtimeOrder: [],
      loaded: false,
      loading: false,
      loadingPromise: null,
      fetchError: '',
      localVars: {},
      appliedVars: {},
      jsLoaded: {},
      applyToken: 0,
      applying: false,
      listeners: []
    },
    // Plugin management panel.
    pluginsOpen: false,
    pluginsSig: '',
    pluginsFetching: false,
    pluginsRefetch: false,
    pl: {
      status: null,
      loading: false,
      error: '',
      busy: '',
      installBusy: false,
      installNote: '',
      installError: false
    },
    pluginInstallTimer: null,
    globalToastTimer: null
  };

  function rootMarkup() {
    return '' +
      '<section id="ow-picker" class="ow-screen ow-picker" aria-label="选择 AI 人格">' +
        '<div class="ow-picker-inner">' +
          '<header class="ow-picker-head">' +
            '<div class="ow-brand">' +
              '<button type="button" class="ow-brand-mark" id="ow-brand-menu" aria-label="打开功能菜单" title="打开功能菜单">' + WHALE_MARK + '</button>' +
              '<span class="ow-brand-text">' +
                '<span class="ow-brand-name">哦鲸鲸</span>' +
                '<span class="ow-brand-tag">OH WHALE · AI COMPANIONS</span>' +
              '</span>' +
            '</div>' +
            '<div class="ow-head-actions">' +
              '<button type="button" class="ow-round-btn" id="ow-refresh" aria-label="刷新人格列表" title="刷新列表">' + ico('refresh') + '</button>' +
              '<button type="button" class="ow-my-btn" id="ow-my-btn" aria-label="我的，设置头像" title="我的">' +
                '<span class="ow-my-chip" id="ow-my-chip">' + ico('user') + '</span>' +
              '</button>' +
            '</div>' +
          '</header>' +

          '<div class="ow-search">' +
            '<span class="ow-search-ico">' + ico('search') + '</span>' +
            '<input id="ow-search-input" type="search" autocomplete="off" spellcheck="false" placeholder="搜索 AI 人格" aria-label="搜索 AI 人格">' +
            '<button type="button" class="ow-search-clear" id="ow-search-clear" aria-label="清空搜索" title="清空搜索" hidden>' + ico('close') + '</button>' +
          '</div>' +

          '<div id="ow-ds-banner" class="ow-ds-banner" hidden>' +
            '<div class="ow-ds-banner-head">' +
              '<span class="ow-ds-banner-ico">' + ico('spark') + '</span>' +
              '<span class="ow-ds-banner-copy">' +
                '<strong class="ow-ds-banner-title">用 DeepSeek 账号一键开始 · 不用导入 API Key</strong>' +
                '<small class="ow-ds-banner-sub" id="ow-ds-banner-note" hidden>正在等待登录完成…完成授权后会自动配置对话模型</small>' +
              '</span>' +
            '</div>' +
            '<div class="ow-ds-banner-actions">' +
              '<button type="button" class="ow-ds-banner-btn is-primary" id="ow-ds-banner-login">登录 DeepSeek 账号</button>' +
              '<button type="button" class="ow-ds-banner-btn" id="ow-ds-banner-models">已有 API Key？模型管理</button>' +
            '</div>' +
          '</div>' +

          '<div class="ow-list-head">' +
            '<div class="ow-list-title"><span class="ow-list-kicker">CHATS</span><span>人格会话</span></div>' +
            '<span class="ow-count-pill" id="ow-count">···</span>' +
          '</div>' +

          '<div id="ow-note" class="ow-note" role="status" hidden></div>' +
          '<div id="ow-list" class="ow-list"></div>' +
        '</div>' +
      '</section>' +

      '<header class="ow-chatbar" id="ow-chatbar">' +
        '<div class="ow-chatbar-inner">' +
          '<button type="button" class="ow-round-btn ow-menu-btn" id="ow-menu-btn" aria-label="打开功能菜单" title="功能菜单">' + ico('menu') + '</button>' +
          '<div class="ow-chat-who">' +
            '<span class="ow-avatar ow-avatar-sm ow-tint-0 ow-avatar-whale" id="ow-chat-avatar"><span class="ow-avatar-char ow-avatar-whale">' + WHALE_MARK + '</span></span>' +
            '<span class="ow-chat-title"><strong id="ow-chat-name">鲸鲸</strong><small><i class="ow-live-dot"></i><span id="ow-chat-sub">AI 陪伴在线</span></small></span>' +
          '</div>' +
          '<button type="button" class="ow-chat-me" id="ow-chat-me" aria-label="打开我的菜单" title="我的">' +
            '<span class="ow-chat-me-avatar" id="ow-chat-me-avatar">' + ico('user') + '</span>' +
          '</button>' +
          '<button type="button" class="ow-mini-toggle" id="ow-minimal-toggle" role="switch" aria-checked="false" aria-label="极简对话插件" title="极简对话插件" hidden>' +
            '<span class="ow-mini-label">极简</span><i class="ow-mini-track"><i class="ow-mini-knob"></i></i>' +
          '</button>' +
          '<button type="button" class="ow-round-btn ow-chat-switch" id="ow-open-list" aria-label="切换人格" title="切换人格">' + ico('people') + '</button>' +
        '</div>' +
      '</header>' +

      '<div id="ow-sheet-backdrop" class="ow-sheet-backdrop" hidden></div>' +
      '<section id="ow-sheet" class="ow-action-menu" role="dialog" aria-modal="true" aria-labelledby="ow-action-title" hidden>' +
        '<span class="ow-action-arrow" id="ow-action-arrow" aria-hidden="true"></span>' +
        '<h2 class="ow-action-sr" id="ow-action-title">消息操作</h2>' +
        '<div class="ow-action-grid" id="ow-action-grid">' +
          '<button type="button" class="ow-action-btn" id="ow-action-copy" aria-label="复制消息文字">' + ico('copy') + '<span>复制</span></button>' +
          '<button type="button" class="ow-action-btn" id="ow-action-forward" aria-label="转发消息">' + ico('forward') + '<span>转发</span></button>' +
          '<button type="button" class="ow-action-btn" id="ow-action-tts" aria-label="将消息转为语音朗读">' + ico('volume') + '<span>转语音</span></button>' +
          '<button type="button" class="ow-action-btn" id="ow-action-image" aria-label="文生图，接口预留">' + ico('image') + '<span>文生图<em class="ow-action-tag">预留</em></span></button>' +
        '</div>' +
        '<div class="ow-forward-panel" id="ow-forward-panel" hidden>' +
          '<div class="ow-forward-head">' +
            '<button type="button" class="ow-forward-back" id="ow-forward-back" aria-label="返回消息操作">' + ico('back') + '</button>' +
            '<strong class="ow-forward-title" id="ow-forward-title">转发给</strong>' +
          '</div>' +
          '<div class="ow-forward-list" id="ow-forward-list" role="list"></div>' +
        '</div>' +
      '</section>' +

      '<div id="ow-profile-backdrop" class="ow-sheet-backdrop ow-profile-backdrop" hidden></div>' +
      '<aside id="ow-profile-sheet" class="ow-side-drawer ow-profile-drawer" role="dialog" aria-modal="true" aria-labelledby="ow-side-title" hidden>' +
        '<div class="ow-side-head">' +
          '<div class="ow-side-heading"><span class="ow-side-kicker">MY SPACE</span><h2 id="ow-side-title">我的</h2></div>' +
          '<button type="button" class="ow-round-btn ow-profile-close" id="ow-profile-close" aria-label="关闭">' + ico('close') + '</button>' +
        '</div>' +
        '<div class="ow-side-scroll">' +
          '<button type="button" class="ow-side-me" id="ow-side-me" aria-label="更换我的头像" title="更换我的头像">' +
            '<span class="ow-profile-avatar" id="ow-profile-avatar">' + ico('user') + '</span>' +
            '<span class="ow-side-me-text"><strong>我的头像</strong><small id="ow-avatar-pick-text">导入头像</small></span>' +
            '<span class="ow-side-me-cam" aria-hidden="true">' + ico('camera') + '</span>' +
          '</button>' +
          '<input type="file" id="ow-avatar-input" class="ow-avatar-input" accept="image/*" aria-label="选择头像图片">' +
          '<p class="ow-side-hint">从相册或文件选一张图片，自动裁成圆形头像。头像只保存在本机，不会上传，并同步到聊天、消息与顶栏。</p>' +
          '<button type="button" class="ow-profile-remove" id="ow-profile-remove" hidden>恢复默认头像</button>' +
          '<div class="ow-side-label">APPEARANCE</div>' +
          '<button type="button" class="ow-side-item" id="ow-side-theme" aria-label="主题风格">' +
            '<span class="ow-side-item-ico">' + ico('palette') + '</span>' +
            '<span class="ow-side-item-text"><strong>主题风格</strong><small id="ow-side-theme-sub">虎鲸 Orca</small></span>' +
            '<span class="ow-side-item-arrow">' + ico('chevron') + '</span>' +
          '</button>' +
          '<div class="ow-side-label">PLUGINS</div>' +
          '<button type="button" class="ow-side-item" id="ow-side-install-plugin" aria-label="安装本地插件">' +
            '<span class="ow-side-item-ico">' + ico('puzzle') + '</span>' +
            '<span class="ow-side-item-text"><strong>安装本地插件</strong><small>ZIP · 主题 / 功能插件</small></span>' +
            '<span class="ow-side-item-arrow">' + ico('chevron') + '</span>' +
          '</button>' +
          '<div class="ow-side-label">ACCOUNT</div>' +
          '<button type="button" class="ow-side-item" id="ow-side-account">' +
            '<span class="ow-side-item-ico">' + ico('spark') + '</span>' +
            '<span class="ow-side-item-text"><strong>DeepSeek 账号</strong><small id="ow-side-account-sub">查看账号</small></span>' +
            '<span class="ow-side-item-arrow">' + ico('chevron') + '</span>' +
          '</button>' +
          '<div class="ow-side-label">SUPPORT</div>' +
          '<button type="button" class="ow-side-item" id="ow-side-sponsor" aria-label="赞助作者">' +
            '<span class="ow-side-item-ico">' + ico('heart') + '</span>' +
            '<span class="ow-side-item-text"><strong>赞助作者</strong><small>支付宝 / 微信收款码</small></span>' +
            '<span class="ow-side-item-arrow">' + ico('chevron') + '</span>' +
          '</button>' +
        '</div>' +
      '</aside>' +

      '<div id="ow-theme-backdrop" class="ow-sheet-backdrop ow-theme-backdrop" hidden></div>' +
      '<section id="ow-theme-panel" class="ow-theme-panel" role="dialog" aria-modal="true" aria-labelledby="ow-theme-title" hidden>' +
        '<div class="ow-theme-head">' +
          '<div class="ow-side-heading"><span class="ow-side-kicker">APPEARANCE</span><h2 id="ow-theme-title">主题风格</h2></div>' +
          '<div class="ow-theme-head-actions">' +
            '<button type="button" class="ow-round-btn" id="ow-theme-refresh" aria-label="刷新主题列表" title="刷新主题列表">' + ico('refresh') + '</button>' +
            '<button type="button" class="ow-round-btn" id="ow-theme-close" aria-label="关闭主题风格">' + ico('close') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="ow-theme-scroll">' +
          '<p class="ow-theme-hint" id="ow-theme-hint">选择主题后会立即生效并保存到主题配置；默认主题始终可用。</p>' +
          '<button type="button" class="ow-theme-add" id="ow-theme-add" aria-label="添加主题（选择主题插件 ZIP）">' +
            '<span class="ow-theme-add-ico" aria-hidden="true">' + ico('plus') + '</span>' +
            '<span class="ow-theme-add-text"><strong>添加主题</strong><small>选择主题插件 ZIP，安装后在这里启用</small></span>' +
            '<span class="ow-theme-add-arrow" aria-hidden="true">' + ico('chevron') + '</span>' +
          '</button>' +
          '<div id="ow-theme-list" class="ow-theme-list" role="list"></div>' +
        '</div>' +
      '</section>' +

      '<div class="ow-switch-veil" id="ow-switch-veil" role="status" aria-live="polite" aria-busy="true" hidden>' +
        '<div class="ow-switch-rings" aria-hidden="true"><i></i><i></i><i></i></div>' +
        '<div class="ow-switch-card">' +
          '<span class="ow-avatar ow-switch-avatar ow-avatar-whale" id="ow-switch-avatar"><span class="ow-avatar-char ow-avatar-whale">' + WHALE_MARK + '</span></span>' +
          '<span class="ow-switch-spinner" aria-hidden="true"></span>' +
          '<strong id="ow-switch-name">正在切换人格</strong>' +
          '<small id="ow-switch-sub">正在加载人格与历史会话…</small>' +
          '<span class="ow-switch-progress" aria-hidden="true"><i></i></span>' +
        '</div>' +
      '</div>' +
      '<div class="ow-toast" id="ow-toast" role="status" hidden></div>';
  }

  function ambientMarkup() {
    return '' +
      '<div class="ow-orb ow-orb-a"></div>' +
      '<div class="ow-orb ow-orb-b"></div>' +
      '<svg class="ow-ambient-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMax slice">' +
        '<defs>' +
          '<linearGradient id="ow-wave-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".62"/><stop offset="1" stop-color="#8db9ff" stop-opacity=".1"/></linearGradient>' +
          '<linearGradient id="ow-wave-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5d96ff" stop-opacity=".22"/><stop offset="1" stop-color="#cfe5ff" stop-opacity=".03"/></linearGradient>' +
        '</defs>' +
        '<g fill="none" stroke="#4a82f0">' +
          '<circle cx="332" cy="128" r="86" stroke-opacity=".15"/>' +
          '<circle cx="332" cy="128" r="128" stroke-opacity=".09" stroke-dasharray="2 8"/>' +
          '<circle cx="332" cy="128" r="174" stroke-opacity=".06"/>' +
          '<path d="M22 144h112M22 152h52" stroke-opacity=".12"/>' +
        '</g>' +
        '<g opacity=".095" transform="translate(214 596) scale(10.4)" fill="#2f66e8"><path d="' + FISH_LOGO_PATH + '"/></g>' +
        '<path d="M0 648c70-36 134-45 210-18 66 24 120 20 180-8v222H0Z" fill="url(#ow-wave-a)"/>' +
        '<path d="M0 716c82-34 154-26 228 2 55 21 108 17 162-4v130H0Z" fill="url(#ow-wave-b)"/>' +
      '</svg>' +
      '<div class="ow-grid"></div>';
  }

  function cacheRefs() {
    var ids = ['ow-root', 'ow-picker', 'ow-brand-menu', 'ow-my-btn', 'ow-my-chip', 'ow-refresh', 'ow-search-input', 'ow-search-clear', 'ow-count',
      'ow-ds-banner', 'ow-ds-banner-login', 'ow-ds-banner-models', 'ow-ds-banner-note',
      'ow-note', 'ow-list', 'ow-chatbar', 'ow-chat-avatar', 'ow-chat-name',
      'ow-chat-sub', 'ow-menu-btn', 'ow-chat-me', 'ow-chat-me-avatar', 'ow-minimal-toggle', 'ow-open-list', 'ow-sheet-backdrop', 'ow-sheet',
      'ow-action-grid', 'ow-action-copy', 'ow-action-forward', 'ow-action-tts', 'ow-action-image', 'ow-action-arrow',
      'ow-forward-panel', 'ow-forward-back', 'ow-forward-title', 'ow-forward-list',
      'ow-profile-backdrop', 'ow-profile-sheet', 'ow-profile-close', 'ow-profile-avatar', 'ow-avatar-input',
      'ow-avatar-pick-text', 'ow-profile-remove', 'ow-side-me', 'ow-side-account', 'ow-side-account-sub',
      'ow-side-theme', 'ow-side-theme-sub', 'ow-theme-backdrop', 'ow-theme-panel', 'ow-theme-close',
      'ow-theme-refresh', 'ow-theme-list', 'ow-theme-hint',
      'ow-theme-add',
      'ow-side-install-plugin', 'ow-side-sponsor',
      'ow-switch-veil', 'ow-switch-avatar', 'ow-switch-name', 'ow-switch-sub', 'ow-toast'];
    for (var i = 0; i < ids.length; i++) state.refs[ids[i]] = $(ids[i]);
    state.root = state.refs['ow-root'];
    // Friendly aliases used below.
    state.refs.refresh = state.refs['ow-refresh'];
    state.refs.brandMenu = state.refs['ow-brand-menu'];
    state.refs.myBtn = state.refs['ow-my-btn'];
    state.refs.myChip = state.refs['ow-my-chip'];
    state.refs.searchInput = state.refs['ow-search-input'];
    state.refs.searchClear = state.refs['ow-search-clear'];
    state.refs.count = state.refs['ow-count'];
    state.refs.note = state.refs['ow-note'];
    state.refs.list = state.refs['ow-list'];
    state.refs.dsBanner = state.refs['ow-ds-banner'];
    state.refs.dsBannerLogin = state.refs['ow-ds-banner-login'];
    state.refs.dsBannerModels = state.refs['ow-ds-banner-models'];
    state.refs.dsBannerNote = state.refs['ow-ds-banner-note'];
    state.refs.chatAvatar = state.refs['ow-chat-avatar'];
    state.refs.chatName = state.refs['ow-chat-name'];
    state.refs.chatSub = state.refs['ow-chat-sub'];
    state.refs.menuBtn = state.refs['ow-menu-btn'];
    state.refs.chatMe = state.refs['ow-chat-me'];
    state.refs.chatMeAvatar = state.refs['ow-chat-me-avatar'];
    state.refs.minimalToggle = state.refs['ow-minimal-toggle'];
    state.refs.openList = state.refs['ow-open-list'];
    state.refs.sheetBackdrop = state.refs['ow-sheet-backdrop'];
    state.refs.sheet = state.refs['ow-sheet'];
    state.refs.actionGrid = state.refs['ow-action-grid'];
    state.refs.actionCopy = state.refs['ow-action-copy'];
    state.refs.actionForward = state.refs['ow-action-forward'];
    state.refs.actionTts = state.refs['ow-action-tts'];
    state.refs.actionImage = state.refs['ow-action-image'];
    state.refs.actionArrow = state.refs['ow-action-arrow'];
    state.refs.forwardPanel = state.refs['ow-forward-panel'];
    state.refs.forwardBack = state.refs['ow-forward-back'];
    state.refs.forwardTitle = state.refs['ow-forward-title'];
    state.refs.forwardList = state.refs['ow-forward-list'];
    state.refs.profileBackdrop = state.refs['ow-profile-backdrop'];
    state.refs.profile = state.refs['ow-profile-sheet'];
    state.refs.profileClose = state.refs['ow-profile-close'];
    state.refs.profileAvatar = state.refs['ow-profile-avatar'];
    state.refs.avatarInput = state.refs['ow-avatar-input'];
    state.refs.avatarPickText = state.refs['ow-avatar-pick-text'];
    state.refs.profileRemove = state.refs['ow-profile-remove'];
    state.refs.sideMe = state.refs['ow-side-me'];
    state.refs.sideAccount = state.refs['ow-side-account'];
    state.refs.sideAccountSub = state.refs['ow-side-account-sub'];
    state.refs.sideTheme = state.refs['ow-side-theme'];
    state.refs.sideThemeSub = state.refs['ow-side-theme-sub'];
    state.refs.sideInstallPlugin = state.refs['ow-side-install-plugin'];
    state.refs.sideSponsor = state.refs['ow-side-sponsor'];
    state.refs.themeBackdrop = state.refs['ow-theme-backdrop'];
    state.refs.themePanel = state.refs['ow-theme-panel'];
    state.refs.themeClose = state.refs['ow-theme-close'];
    state.refs.themeRefresh = state.refs['ow-theme-refresh'];
    state.refs.themeList = state.refs['ow-theme-list'];
    state.refs.themeHint = state.refs['ow-theme-hint'];
    state.refs.themeAdd = state.refs['ow-theme-add'];
    state.refs.veil = state.refs['ow-switch-veil'];
    state.refs.veilAvatar = state.refs['ow-switch-avatar'];
    state.refs.veilName = state.refs['ow-switch-name'];
    state.refs.veilSub = state.refs['ow-switch-sub'];
    state.refs.toast = state.refs['ow-toast'];
  }

  function ensureRoot() {
    // The ambient backdrop must sit BELOW the console workspace (z-index 1)
    // while the controls root sits ABOVE it (z-index 50). Keeping the backdrop
    // as a root-level body child lets the real message stream stay visible.
    if (!$('ow-ambient')) {
      var ambient = doc.createElement('div');
      ambient.id = 'ow-ambient';
      ambient.className = 'ow-ambient';
      ambient.setAttribute('aria-hidden', 'true');
      ambient.innerHTML = ambientMarkup();
      doc.body.appendChild(ambient);
    }
    if (state.root && doc.body && doc.body.contains(state.root)) return;
    var existing = $('ow-root');
    if (!existing) {
      existing = doc.createElement('div');
      existing.id = 'ow-root';
      existing.className = 'ow-root';
      existing.innerHTML = rootMarkup();
      doc.body.appendChild(existing);
    } else {
      existing.className = 'ow-root';
    }
    cacheRefs();
    bindRootEvents();
    applyMinimalUI();
    applyProfileUI();
    updateThemeEntry();
    renderThemeList();
  }

  function updateSync(ok) {
    var r = state.refs;
    if (!r.syncDot) return;
    r.syncDot.className = 'ow-sync-dot ' + (ok ? 'is-on' : 'is-off');
    r.syncText.textContent = ok ? '已连接 WhaleLife · 会话与网页版同步' : '未连接到 WhaleLife · 点右上角重试';
  }

  function setNote(message, type) {
    var note = state.refs.note;
    if (!note) return;
    if (!message) {
      note.hidden = true;
      note.textContent = '';
      note.className = 'ow-note';
      return;
    }
    note.hidden = false;
    note.textContent = message;
    note.className = 'ow-note ' + (type === 'error' ? 'is-error' : 'is-info');
  }

  function showToast(message, isError) {
    var toast = state.refs.toast;
    if (!toast) return;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    toast.textContent = message;
    toast.className = 'ow-toast ' + (isError ? 'is-error' : 'is-ok');
    toast.hidden = false;
    state.toastTimer = setTimeout(function () {
      if (state.refs.toast) state.refs.toast.hidden = true;
    }, 2300);
  }

  // Toast that also works in console mode (where #ow-root is not displayed) and
  // above the account / plugin overlays.
  function showGlobalToast(message, isError) {
    if (!doc.body) return;
    var g = $('ow-global-toast');
    if (!g) {
      g = doc.createElement('div');
      g.id = 'ow-global-toast';
      g.className = 'ow-global-toast';
      g.setAttribute('role', 'status');
      doc.body.appendChild(g);
    }
    if (state.globalToastTimer) clearTimeout(state.globalToastTimer);
    g.textContent = message;
    g.className = 'ow-global-toast ' + (isError ? 'is-error' : 'is-ok');
    g.hidden = false;
    state.globalToastTimer = setTimeout(function () {
      if (g) g.hidden = true;
    }, 2800);
  }

  function notifyToast(message, isError) {
    var useGlobal = state.accountOpen || state.pluginsOpen || state.profileOpen || state.themePanelOpen || !state.refs.toast || !doc.body || !doc.body.classList.contains('ow-ready');
    if (useGlobal) {
      // Mirror into the in-root toast as well so both DOM hooks stay in sync.
      if (state.refs.toast) {
        try { showToast(message, isError); } catch (e) {}
      }
      showGlobalToast(message, isError);
    } else {
      showToast(message, isError);
    }
  }

  function callNative(method, args) {
    var native = window.OhWhaleNative;
    if (!native || typeof native[method] !== 'function') return false;
    try {
      native[method].apply(native, args || []);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Tell the native shell the skin/mode is on screen so it can hide the
  // loading cover. Only call once per visible mode; if the bridge is not
  // available yet, tryBoot will retry on its next tick.
  function markPageReady() {
    if (!state.themeBootDone) {
      state.pageReadyWaiting = true;
      return;
    }
    var mode = state.consoleMode ? 'console' : (state.screen === 'chat' ? 'chat' : 'picker');
    if (state.pageReadySent === mode) return;
    if (callNative('pageReady', [])) state.pageReadySent = mode;
  }

  function openExternalOverlay(kind, url) {
    var native = window.OhWhaleNative;
    var method = kind === 'recharge' ? 'openDeepSeekRecharge' : 'openDeepSeekLogin';
    if (native && typeof native[method] === 'function') {
      try {
        native[method](url);
        return 'native';
      } catch (e) {}
    }
    try {
      var win = window.open(url, '_blank');
      return win ? 'browser' : 'blocked';
    } catch (e2) {
      return 'blocked';
    }
  }

  function beginRefreshSpin() {
    var btn = state.refs.refresh;
    if (!btn) return;
    state.refreshSpinUntil = Date.now() + 900;
    btn.classList.add('is-spinning');
    btn.setAttribute('aria-busy', 'true');
    if (state.refreshSpinTimer) {
      clearTimeout(state.refreshSpinTimer);
      state.refreshSpinTimer = null;
    }
  }

  function endRefreshSpin() {
    var btn = state.refs.refresh;
    if (!btn) return;
    var remain = Math.max(0, (state.refreshSpinUntil || 0) - Date.now());
    var finish = function () {
      if (state.refs.refresh) {
        state.refs.refresh.classList.remove('is-spinning');
        state.refs.refresh.removeAttribute('aria-busy');
      }
      state.refreshSpinTimer = null;
    };
    if (state.refreshSpinTimer) clearTimeout(state.refreshSpinTimer);
    if (remain > 0) state.refreshSpinTimer = setTimeout(finish, remain);
    else finish();
  }

  // Any refresh-like button (console topbar #refresh, extension refresh
  // buttons, etc.) gets the same visible icon rotation for ~1s per click.
  function spinRefreshButton(btn, minMs) {
    if (!btn || btn.nodeType !== 1) return;
    var duration = typeof minMs === 'number' ? minMs : REFRESH_SPIN_MS;
    var now = Date.now();
    var until = Math.max(Number(btn.__owSpinUntil) || 0, now + duration);
    btn.__owSpinUntil = until;
    btn.classList.add('is-spinning');
    btn.classList.add('ow-spinning');
    btn.setAttribute('aria-busy', 'true');
    if (btn.__owSpinTimer) clearTimeout(btn.__owSpinTimer);
    var tick = function () {
      var remain = (Number(btn.__owSpinUntil) || 0) - Date.now();
      if (remain > 0) {
        btn.__owSpinTimer = setTimeout(tick, remain);
        return;
      }
      btn.__owSpinTimer = null;
      btn.classList.remove('is-spinning');
      btn.classList.remove('ow-spinning');
      btn.removeAttribute('aria-busy');
    };
    btn.__owSpinTimer = setTimeout(tick, Math.max(0, until - now));
  }

  function isRefreshLikeButton(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = String(el.tagName || '').toLowerCase();
    if (tag !== 'button' && tag !== 'a' && el.getAttribute('role') !== 'button') return false;
    if (el.id === 'refresh' || el.id === 'ow-refresh') return true;
    if (el.hasAttribute('data-ow-refresh') || el.classList.contains('refresh-btn')) return true;
    if (el.querySelector('[data-icon="refresh"]')) return true;
    var label = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
    var txt = trim(el.textContent || '');
    if (label.indexOf('刷新') < 0 && txt.indexOf('刷新') !== 0) return false;
    return !!(el.querySelector('svg, .ow-svg, [data-icon], .icon') || el.classList.contains('icon-btn'));
  }

  function handleGlobalRefreshClick(event) {
    var target = event.target;
    if (!target) return;
    var btn = closest(target, '#refresh');
    if (!btn) {
      var candidate = closest(target, 'button, a, [role="button"]');
      if (candidate && candidate.id !== 'ow-refresh' && isRefreshLikeButton(candidate)) btn = candidate;
    }
    if (!btn || btn.id === 'ow-refresh') return;
    if (btn.disabled) return;
    spinRefreshButton(btn, REFRESH_SPIN_MS);
  }

  function hookExtensionFrameRefresh(frameDoc) {
    if (!frameDoc || frameDoc.__owRefreshHooked) return;
    frameDoc.__owRefreshHooked = true;
    try {
      var style = frameDoc.createElement('style');
      style.id = 'ow-ext-refresh-spin';
      style.textContent = '@keyframes ow-spin{to{transform:rotate(360deg)}}.ow-spinning svg, .ow-spinning [data-icon="refresh"], .ow-spinning .ow-svg, .is-spinning svg, .is-spinning [data-icon="refresh"], .is-spinning .ow-svg{transform-origin:50% 50%;animation:ow-spin .75s linear infinite}.ow-spinning:not(:has(svg)):not(:has([data-icon="refresh"])):not(:has(.ow-svg)){transform-origin:50% 50%;animation:ow-spin .75s linear infinite}';
      frameDoc.head.appendChild(style);
    } catch (e) {}
    try {
      frameDoc.addEventListener('click', function (frameEvent) {
        var t = frameEvent.target;
        if (!t) return;
        var candidate = closest(t, 'button, a, [role="button"]');
        if (!candidate) return;
        var tag = String(candidate.tagName || '').toLowerCase();
        if (tag !== 'button' && tag !== 'a' && candidate.getAttribute('role') !== 'button') return;
        var hasRefreshIcon = !!candidate.querySelector('[data-icon="refresh"], .ow-svg, svg');
        var label = (candidate.getAttribute('aria-label') || '') + ' ' + (candidate.getAttribute('title') || '') + ' ' + trim(candidate.textContent || '');
        if (!hasRefreshIcon && label.indexOf('刷新') < 0) return;
        if (label.indexOf('刷新') < 0 && !candidate.querySelector('[data-icon="refresh"]')) return;
        spinRefreshButton(candidate, REFRESH_SPIN_MS);
      }, true);
    } catch (e) {}
  }

  function renderAvatarSlot(el, avatar, fallbackIcon) {
    if (!el) return;
    if (avatar) {
      var img = doc.createElement('img');
      img.src = avatar;
      img.alt = '我的头像';
      el.innerHTML = '';
      el.appendChild(img);
      el.classList.add('has-image');
    } else {
      el.innerHTML = ico(fallbackIcon || 'user');
      el.classList.remove('has-image');
    }
  }

  function applyProfileUI() {
    var avatar = state.profile && state.profile.avatar ? state.profile.avatar : '';
    var r = state.refs;
    renderAvatarSlot(r.myChip, avatar, 'user');
    renderAvatarSlot(r.profileAvatar, avatar, 'user');
    if (r.profileRemove) r.profileRemove.hidden = !avatar;
    if (r.avatarPickText) r.avatarPickText.textContent = avatar ? '更换头像' : '导入头像';
    updateSideAccountEntry();
    syncGlobalAvatars();
  }

  function updateSideAccountEntry() {
    var sub = state.refs.sideAccountSub;
    if (!sub) return;
    var ds = state.ds;
    if (ds.missing) {
      sub.textContent = '账号服务不可用';
    } else if (ds.signedIn) {
      var user = ds.status && ds.status.user && typeof ds.status.user === 'object' ? ds.status.user : {};
      var name = user.name ? String(user.name) : '';
      sub.textContent = (name ? name + ' · ' : '已登录 · ') + '管理账号';
    } else if (ds.loginPending || ds.pending) {
      sub.textContent = '等待登录完成…';
    } else if (ds.loaded) {
      sub.textContent = '未登录 · 点击登录';
    } else {
      sub.textContent = '查看账号';
    }
  }

  function openProfile() {
    if (state.switchingId) return;
    if (!state.root || !doc.body || !doc.body.contains(state.root)) {
      try { ensureRoot(); bindGlobalOnce(); } catch (e) {}
    }
    closeSheet();
    closeThemePanel();
    closeMenu();
    closeAccountPanel();
    closePluginsPanel();
    pressCancel();
    var r = state.refs;
    if (!r.profile || !r.profileBackdrop) return;
    applyProfileUI();
    state.profileOpen = true;
    if (doc.body) doc.body.classList.add('ow-profile-open');
    r.profileBackdrop.hidden = false;
    r.profile.hidden = false;
  }

  function closeProfile() {
    var r = state.refs;
    state.profileOpen = false;
    if (doc.body) doc.body.classList.remove('ow-profile-open');
    if (r.profile) r.profile.hidden = true;
    if (r.profileBackdrop) r.profileBackdrop.hidden = true;
    if (r.avatarInput) r.avatarInput.value = '';
  }

  function saveProfileAvatar(avatar) {
    if (!state.profile) state.profile = { avatar: '' };
    var previous = state.profile.avatar || '';
    state.profile.avatar = avatar || '';
    if (!writeProfile(state.profile)) {
      state.profile.avatar = previous;
      showToast('头像保存失败：本机存储空间不足', true);
      return false;
    }
    applyProfileUI();
    return true;
  }

  function removeProfileAvatar() {
    if (!state.profile || !state.profile.avatar) return;
    if (saveProfileAvatar('')) showToast('已恢复默认头像', false);
  }

  function processAvatarFile(file, onReady) {
    if (!file) return;
    var type = String(file.type || '').toLowerCase();
    var name = String(file.name || '');
    if (type.indexOf('image/') !== 0 && !/\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(name)) {
      showToast('请选择一张图片文件', true);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast('图片太大啦，请选择 20MB 以内的图片', true);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      showToast('读取图片失败，请换一张试试', true);
    };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () {
        showToast('无法识别这张图片，请换一张试试', true);
      };
      img.onload = function () {
        try {
          var width = img.naturalWidth || img.width;
          var height = img.naturalHeight || img.height;
          if (!width || !height) throw new Error('empty image');
          var size = 320;
          var ratio = Math.max(size / width, size / height);
          var drawW = width * ratio;
          var drawH = height * ratio;
          var canvas = doc.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          var ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('no canvas');
          ctx.fillStyle = '#eef6ff';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
          var dataUrl = '';
          try {
            dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          } catch (encodeError) {
            dataUrl = canvas.toDataURL('image/png');
          }
          if (!dataUrl || dataUrl.indexOf('data:image/') !== 0) throw new Error('encode failed');
          onReady(dataUrl);
        } catch (e) {
          showToast('头像处理失败，请换一张图片试试', true);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  function handleAvatarFile(file) {
    processAvatarFile(file, function (dataUrl) {
      if (saveProfileAvatar(dataUrl)) showToast('头像已更新', false);
    });
  }

  function savePersonaAvatar(personaId, dataUrl) {
    var id = String(personaId || '');
    if (!id) return false;
    if (!state.personaAvatars) state.personaAvatars = {};
    var previous = state.personaAvatars[id] || '';
    state.personaAvatars[id] = dataUrl || '';
    if (!writePersonaAvatars(state.personaAvatars)) {
      if (previous) state.personaAvatars[id] = previous;
      else delete state.personaAvatars[id];
      showToast('头像保存失败：本机存储空间不足', true);
      return false;
    }
    refreshPersonaAvatarViews();
    return true;
  }

  function handlePersonaAvatarFile(personaId, file) {
    var id = String(personaId || '');
    if (!id) return;
    processAvatarFile(file, function (dataUrl) {
      if (savePersonaAvatar(id, dataUrl)) {
        var persona = findPersona(id);
        showToast((persona ? persona.name : '人格') + '的头像已更新', false);
      }
    });
  }

  function ensurePersonaAvatarInput() {
    if (!doc.body) return null;
    var input = $('ow-persona-avatar-input');
    if (!input) {
      input = doc.createElement('input');
      input.type = 'file';
      input.id = 'ow-persona-avatar-input';
      input.className = 'ow-avatar-input ow-persona-avatar-global-input';
      input.accept = 'image/*';
      input.setAttribute('aria-label', '选择人格头像图片');
      doc.body.appendChild(input);
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        var personaId = state.avatarPersonaId;
        input.value = '';
        state.avatarPersonaId = '';
        if (file && personaId) handlePersonaAvatarFile(personaId, file);
      });
    }
    return input;
  }

  function requestPersonaAvatarImport(personaId) {
    var id = String(personaId || '');
    if (!id) return;
    var input = ensurePersonaAvatarInput();
    if (!input) return;
    state.avatarPersonaId = id;
    try {
      input.click();
    } catch (e) {
      showToast('无法打开图片选择器，请再试一次', true);
    }
  }

  function isExtensionPage() {
    var hash = String(location.hash || '').replace(/^#/, '');
    if (hash.indexOf('extension:') === 0 || hash.indexOf('plugin:') === 0) return true;
    var first = hash.split('/')[0] || 'overview';
    if (first === 'chat' || PAGE_TITLES[first]) return false;
    var content = $('content') || doc.getElementById('content');
    return !!(content && (content.querySelector('.extension-panel') || content.querySelector('.plugin-workspace')));
  }

  function updateExtensionPageClass() {
    if (!doc.body) return false;
    var ext = isExtensionPage();
    doc.body.classList.toggle('ow-extension-page', ext);
    return ext;
  }

  function bindExtensionFrameFit(frame) {
    if (!frame || frame.__owFitLoadBound) return;
    frame.__owFitLoadBound = true;
    try {
      frame.addEventListener('load', function () {
        updateExtensionPageClass();
        ensureExtensionFrameFit();
      });
    } catch (e) {}
  }

  function ensureExtensionContentObserver() {
    if (typeof window.MutationObserver !== 'function') return;
    var content = $('content') || doc.getElementById('content');
    if (!content) return;
    if (state.extensionObserver && state.extensionObserved === content) return;
    if (state.extensionObserver) {
      try { state.extensionObserver.disconnect(); } catch (e) {}
    }
    state.extensionObserved = content;
    state.extensionObserver = new MutationObserver(function () {
      try {
        updateExtensionPageClass();
        if (isExtensionPage()) ensureExtensionFrameFit();
      } catch (e) {}
    });
    state.extensionObserver.observe(content, { childList: true, subtree: true });
  }

  function ensureExtensionFrameFit() {
    var frames = doc.querySelectorAll('iframe.extension-frame');
    for (var i = 0; i < frames.length; i++) {
      bindExtensionFrameFit(frames[i]);
      try {
        var frameDoc = frames[i].contentDocument;
        if (!frameDoc || !frameDoc.head) continue;
        hookExtensionFrameRefresh(frameDoc);
        if (frameDoc.getElementById('ow-ext-fit')) continue;
        var style = frameDoc.createElement('style');
        style.id = 'ow-ext-fit';
        style.textContent = '@media (max-width:720px){html,body{max-width:100%!important;overflow-x:hidden!important}main{max-width:100%!important}.grid,.fields{grid-template-columns:minmax(0,1fr)!important}.grid>*,.card,section,form{min-width:0!important;max-width:100%!important;box-sizing:border-box!important}input,select,textarea,button{max-width:100%!important;box-sizing:border-box!important}.sleep-timezone{flex-wrap:wrap!important;gap:8px 12px!important}.sleep-timezone input{flex:1 1 140px!important;width:auto!important;min-width:0!important}}';
        frameDoc.head.appendChild(style);
      } catch (e) {}
    }
  }

  /* ------------------------------------------------------------------------
   * DeepSeek account: status, login, balance, auto model configuration
   * ---------------------------------------------------------------------- */

  function normalizeDeepSeekModels(models) {
    var out = [];
    var seen = {};
    var list = Array.isArray(models) ? models : [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var id = '';
      var name = '';
      if (typeof item === 'string') {
        id = trim(item);
        name = id;
      } else if (item && typeof item === 'object') {
        id = trim(item.id || item.model || '');
        name = trim(item.name || item.displayName || id);
      }
      if (!id || seen[id]) continue;
      seen[id] = true;
      out.push({ id: id, name: name || id });
    }
    if (!out.length) {
      for (var j = 0; j < DS_FALLBACK_MODELS.length; j++) {
        out.push({ id: DS_FALLBACK_MODELS[j].id, name: DS_FALLBACK_MODELS[j].name });
      }
    }
    return out;
  }

  function findProviderIn(cfg, id) {
    var providers = cfg && Array.isArray(cfg.providers) ? cfg.providers : [];
    for (var i = 0; i < providers.length; i++) {
      if (providers[i] && String(providers[i].id) === String(id)) return providers[i];
    }
    return null;
  }

  function isProviderUsable(provider) {
    if (!provider || !provider.id) return false;
    if (provider.enabled === false) return false;
    if (provider.has_key === false) return false;
    return String(provider.protocol || 'openai-compatible') === 'openai-compatible';
  }

  function isUsableChatModelId(cfg, modelId) {
    if (!cfg || !modelId) return false;
    var models = Array.isArray(cfg.models) ? cfg.models : [];
    var model = null;
    for (var i = 0; i < models.length; i++) {
      if (models[i] && String(models[i].id) === String(modelId)) {
        model = models[i];
        break;
      }
    }
    if (!model) return false;
    if (model.enabled === false || model.type !== 'chat') return false;
    if (model.configuration_error) return false;
    return isProviderUsable(findProviderIn(cfg, model.provider));
  }

  function hasUsableChatModel(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    if (isUsableChatModelId(cfg, cfg.bindings && cfg.bindings.chat)) return true;
    var models = Array.isArray(cfg.models) ? cfg.models : [];
    for (var i = 0; i < models.length; i++) {
      var m = models[i];
      if (!m || m.enabled === false || m.type !== 'chat' || m.configuration_error) continue;
      if (isProviderUsable(findProviderIn(cfg, m.provider))) return true;
    }
    if (!Array.isArray(cfg.models)) {
      var providers = Array.isArray(cfg.providers) ? cfg.providers : [];
      for (var p = 0; p < providers.length; p++) {
        var pr = providers[p];
        if (pr && pr.enabled !== false && pr.model && isProviderUsable(pr)) return true;
      }
    }
    return false;
  }

  function cleanProviderRecord(p, isAccount) {
    if (!p || !p.id) return null;
    var out = {
      id: String(p.id),
      name: String(p.name || p.id),
      protocol: String(p.protocol || 'openai-compatible'),
      base_url: String(p.base_url || ''),
      enabled: p.enabled !== false,
      timeout_seconds: Number(p.timeout_seconds) > 0 ? Number(p.timeout_seconds) : (isAccount ? 180 : 120),
      proxy_url: String(p.proxy_url || '')
    };
    if (isAccount) out.api_key = 'deepseek-account-local';
    return out;
  }

  function cleanModelRecord(m) {
    var out = {
      id: String(m.id),
      name: String(m.name || m.model || m.id),
      provider: String(m.provider || ''),
      model: String(m.model || m.id),
      type: String(m.type || 'chat'),
      enabled: m.enabled !== false,
      parameters: (m.parameters && typeof m.parameters === 'object' && Object.prototype.toString.call(m.parameters) !== '[object Array]') ? m.parameters : {},
      dimensions: m.dimensions == null ? null : m.dimensions,
      context_window: m.context_window == null ? null : m.context_window
    };
    if (m.reasoning_language != null) out.reasoning_language = m.reasoning_language;
    if (m.reasoning_compatibility != null) out.reasoning_compatibility = m.reasoning_compatibility;
    return out;
  }

  function slugModelId(raw, fallback) {
    var base = String(raw || fallback || 'model').replace(/[^a-zA-Z0-9_.-]+/g, '-').replace(/^[^a-zA-Z0-9]+/, '');
    if (!base) base = 'model';
    var out = 'dsa-' + base;
    if (out.length > 80) out = out.slice(0, 80);
    return out;
  }

  // The native account service may report proxyUrl with or without its "/v1"
  // suffix (and with or without a trailing slash). The provider base_url must
  // always end in a single "/v1".
  function deepSeekProxyBase(proxyUrl) {
    var base = String(proxyUrl || '').replace(/\/+$/, '');
    if (!base) return '';
    if (/\/v1$/i.test(base)) return base;
    return base + '/v1';
  }

  function uniqueModelId(base, used) {
    var id = base;
    var n = 2;
    while (used[id]) {
      var suffix = '-' + n;
      id = base.slice(0, 80 - suffix.length) + suffix;
      n++;
    }
    return id;
  }

  // DeepSeek V4.1F is the model we bind after a fresh account login. Prefer
  // the exact "deepseek-flash" id; otherwise accept any id/name that looks like
  // a V4.1 Flash variant.
  function findV41DesiredModel(models) {
    var list = Array.isArray(models) ? models : [];
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].id) === 'deepseek-flash') return list[i];
    }
    var pattern = /v4\.?1.*flash|flash.*v4\.?1/i;
    for (i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      if (pattern.test(String(list[i].id || '') + ' ' + String(list[i].name || ''))) return list[i];
    }
    return null;
  }

  function deepSeekModelDisplayName(desired) {
    var name = trim(desired && (desired.name || desired.id));
    if (String(desired && desired.id) === 'deepseek-flash' && (!name || name === 'deepseek-flash')) {
      return 'DeepSeek-V4.1-Flash';
    }
    return name || String(desired && desired.id || '');
  }

  function findV41ModelConfigId(models) {
    var list = Array.isArray(models) ? models : [];
    var i;
    for (i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || m.provider !== DS_PLUGIN_ID || m.enabled === false || m.type !== 'chat') continue;
      if (String(m.id) === 'deepseek-flash' || String(m.model) === 'deepseek-flash') return String(m.id);
    }
    var pattern = /v4\.?1.*flash|flash.*v4\.?1/i;
    for (i = 0; i < list.length; i++) {
      var mm = list[i];
      if (!mm || mm.provider !== DS_PLUGIN_ID || mm.enabled === false || mm.type !== 'chat') continue;
      if (pattern.test(String(mm.id || '') + ' ' + String(mm.name || '') + ' ' + String(mm.model || ''))) return String(mm.id);
    }
    return '';
  }

  // Build the full /api/model-config save payload from a fresh snapshot.
  // Existing providers/models/bindings are preserved; only the
  // "deepseek-account" provider, its chat models and a broken chat binding
  // are touched.
  function buildDeepSeekAccountConfig(cfg, proxyUrl, desiredModels, options) {
    var opts = options || {};
    var source = cfg && typeof cfg === 'object' ? cfg : {};
    var targetBase = deepSeekProxyBase(proxyUrl);
    var forceV41 = !!opts.forceV41;
    var activePersonaId = String(opts.activePersona || source.activePersona || '');
    var providersIn = Array.isArray(source.providers) ? source.providers : [];
    var modelsIn = Array.isArray(source.models) ? source.models : [];
    var existingDsa = null;
    for (var pi = 0; pi < providersIn.length; pi++) {
      if (providersIn[pi] && String(providersIn[pi].id) === DS_PLUGIN_ID) existingDsa = providersIn[pi];
    }
    var bindingOk = isUsableChatModelId(source, source.bindings && source.bindings.chat);
    var dsaEnabledChat = false;
    for (var mi = 0; mi < modelsIn.length; mi++) {
      var mm = modelsIn[mi];
      if (mm && mm.provider === DS_PLUGIN_ID && mm.enabled !== false && mm.type === 'chat' && !mm.configuration_error) {
        dsaEnabledChat = true;
        break;
      }
    }
    var dsaBase = existingDsa ? String(existingDsa.base_url || '').replace(/\/+$/, '') : '';
    if (!forceV41 && existingDsa && existingDsa.enabled !== false && existingDsa.protocol === 'openai-compatible' &&
        existingDsa.has_key !== false && dsaBase === targetBase && dsaEnabledChat && bindingOk) {
      return { skip: true };
    }
    var providers = [];
    var hasDsaProvider = false;
    for (var pj = 0; pj < providersIn.length; pj++) {
      var p = providersIn[pj];
      if (!p || !p.id) continue;
      if (String(p.id) === DS_PLUGIN_ID) {
        hasDsaProvider = true;
        providers.push({
          id: DS_PLUGIN_ID,
          name: 'DeepSeek 账号',
          protocol: 'openai-compatible',
          base_url: targetBase,
          api_key: 'deepseek-account-local',
          enabled: true,
          timeout_seconds: Number(p.timeout_seconds) > 0 ? Number(p.timeout_seconds) : 180,
          proxy_url: String(p.proxy_url || '')
        });
      } else {
        var cleaned = cleanProviderRecord(p, false);
        if (cleaned) providers.push(cleaned);
      }
    }
    if (!hasDsaProvider) {
      providers.push({
        id: DS_PLUGIN_ID,
        name: 'DeepSeek 账号',
        protocol: 'openai-compatible',
        base_url: targetBase,
        api_key: 'deepseek-account-local',
        enabled: true,
        timeout_seconds: 180,
        proxy_url: ''
      });
    }
    var models = [];
    var usedIds = {};
    var usableDsaIds = [];
    for (var mk = 0; mk < modelsIn.length; mk++) {
      var m0 = modelsIn[mk];
      if (!m0 || !m0.id) continue;
      var cm = cleanModelRecord(m0);
      models.push(cm);
      usedIds[cm.id] = true;
    }
    for (var di = 0; di < desiredModels.length; di++) {
      var desired = desiredModels[di];
      var existing = null;
      for (var mj = 0; mj < models.length; mj++) {
        if (models[mj].provider === DS_PLUGIN_ID && models[mj].model === desired.id) {
          existing = models[mj];
          break;
        }
      }
      if (!existing) {
        var proposed = slugModelId(desired.id);
        for (var mx = 0; mx < models.length; mx++) {
          if (models[mx].id === proposed && models[mx].provider === DS_PLUGIN_ID) {
            existing = models[mx];
            break;
          }
        }
      }
      if (existing) {
        // The native account may briefly expose the fallback id/name before
        // the platform catalog refresh arrives. Once the catalog or our known
        // default labels the model DeepSeek-V4.1-Flash, update the generic
        // fallback name without clobbering a user-renamed model.
        var desiredName = deepSeekModelDisplayName(desired);
        if (String(existing.model) === String(desired.id) &&
            (existing.name === existing.model || existing.name === desired.id ||
             existing.name === 'deepseek-flash' || !existing.name)) {
          existing.name = desiredName;
        }
        if (existing.enabled !== false && existing.type === 'chat' && usableDsaIds.indexOf(existing.id) < 0) usableDsaIds.push(existing.id);
        continue;
      }
      var newId = uniqueModelId(slugModelId(desired.id), usedIds);
      var added = {
        id: newId,
        name: deepSeekModelDisplayName(desired),
        provider: DS_PLUGIN_ID,
        model: desired.id,
        type: 'chat',
        enabled: true,
        parameters: {},
        dimensions: null,
        context_window: 1000000
      };
      models.push(added);
      usedIds[newId] = true;
      usableDsaIds.push(newId);
    }
    if (!usableDsaIds.length && desiredModels.length) {
      // Existing records for every desired model were disabled/non-chat:
      // keep them untouched, and add one enabled duplicate so chat can bind.
      var firstDesired = desiredModels[0];
      var extraId = uniqueModelId(slugModelId(firstDesired.id), usedIds);
      models.push({
        id: extraId,
        name: deepSeekModelDisplayName(firstDesired),
        provider: DS_PLUGIN_ID,
        model: firstDesired.id,
        type: 'chat',
        enabled: true,
        parameters: {},
        dimensions: null,
        context_window: 1000000
      });
      usedIds[extraId] = true;
      usableDsaIds.push(extraId);
    }
    var bindings = {};
    for (var r = 0; r < MODEL_ROLE_KEYS.length; r++) bindings[MODEL_ROLE_KEYS[r]] = null;
    if (source.bindings && typeof source.bindings === 'object') {
      for (var bk in source.bindings) {
        if (Object.prototype.hasOwnProperty.call(source.bindings, bk)) bindings[bk] = source.bindings[bk];
      }
    }
    if (!bindingOk && usableDsaIds.length) bindings.chat = usableDsaIds[0];
    var v41ConfigId = findV41ModelConfigId(models);
    if (forceV41 && v41ConfigId) bindings.chat = v41ConfigId;
    var personasIn = Array.isArray(source.personas) ? source.personas : [];
    var personaModels = {};
    var personaNames = {};
    var activePersonaKnown = false;
    for (var pn = 0; pn < personasIn.length; pn++) {
      var persona = personasIn[pn];
      if (!persona || !persona.id) continue;
      var pid = String(persona.id);
      if (pid === activePersonaId) activePersonaKnown = true;
      personaNames[pid] = String(persona.name || pid);
      var pm = persona.model == null ? null : String(persona.model);
      if (pm && !isUsableChatModelId(source, pm)) {
        // The deepseek-account provider is enabled by this very save, so a
        // persona already bound to one of its enabled chat models stays valid
        // even when the stored snapshot had that provider disabled.
        var validAfterSave = false;
        for (var pmIdx = 0; pmIdx < models.length; pmIdx++) {
          if (models[pmIdx].id === pm && models[pmIdx].provider === DS_PLUGIN_ID &&
              models[pmIdx].enabled !== false && models[pmIdx].type === 'chat') {
            validAfterSave = true;
            break;
          }
        }
        if (!validAfterSave) pm = null;
      }
      personaModels[pid] = pm;
    }
    if (forceV41 && v41ConfigId && activePersonaId && activePersonaKnown) personaModels[activePersonaId] = v41ConfigId;
    var payload = {
      revision: source.revision,
      providers: providers,
      models: models,
      bindings: bindings,
      personaModels: personaModels,
      personaNames: personaNames,
      timezone: source.timezone
    };
    if (source.activePersona) payload.activePersona = source.activePersona;
    if (forceV41 && v41ConfigId && activePersonaId && activePersonaKnown) payload.activePersona = activePersonaId;
    return { skip: false, payload: payload, v41ConfigId: v41ConfigId };
  }

  function refreshPersonasAfterConfig() {
    updateAccountBanner();
    if (state.booted) {
      if (state.loading) state.reloadPersonasAfterLoad = true;
      else loadPersonas(true);
    } else if (doc.body) {
      fetchJson('/api/model-config').then(function (cfg) {
        state.config = cfg || null;
        updateAccountBanner();
        applyComposerChipsUI();
        if (state.accountOpen) renderAccountPanel();
      }, function () {});
    }
  }

  // After an automatic first-time model config save the console page still
  // holds its old in-memory config (its chat send button stays disabled), so
  // the page is reloaded and this notice is shown once the new page is up.
  function consumeAccountReloadNotice() {
    // Do not consume the marker on the page that is about to reload itself
    // (its tryBoot loop keeps running during the 700ms delay).
    if (state.reloadScheduled) return;
    if (storeGet(RELOAD_FLAG_KEY) !== '1') return;
    storeRemove(RELOAD_FLAG_KEY);
    setTimeout(function () {
      notifyToast('已登录 DeepSeek，模型已自动配置', false);
    }, 350);
  }

  function consumeJustSignedIn() {
    state.ds.justSignedIn = false;
    storeRemove(JUST_SIGNED_KEY);
  }

  function ensureDeepSeekAccountModel(status) {
    var st = status && typeof status === 'object' && status.signedIn ? status : (state.ds.status || null);
    if (!st || !st.signedIn) return Promise.resolve({ status: 'skipped', reason: 'signed-out' });
    var proxyUrl = deepSeekProxyBase(st.proxyUrl);
    if (!proxyUrl) return Promise.resolve({ status: 'skipped', reason: 'no-proxy' });
    if (state.ensureModelBusy) {
      state.ensureModelQueued = true;
      return state.ensureModelBusy;
    }
    var desiredModels = normalizeDeepSeekModels(st.models);
    var forceSignIn = !!(state.ds.justSignedIn || storeGet(JUST_SIGNED_KEY) === '1');
    var v41Desired = findV41DesiredModel(desiredModels);
    var forceV41 = forceSignIn && !!v41Desired;
    var activePersona = state.activeId || (state.status && state.status.persona) || '';
    var attempt = 0;
    function attemptOnce() {
      attempt++;
      return fetchJson('/api/model-config').then(function (cfg) {
        var snapshot = cfg || {};
        var built = buildDeepSeekAccountConfig(snapshot, proxyUrl, desiredModels, {
          forceV41: forceV41,
          activePersona: snapshot.activePersona || activePersona
        });
        if (built.skip) return { status: 'skipped', config: snapshot };
        var bindingWasUsable = isUsableChatModelId(snapshot, snapshot.bindings && snapshot.bindings.chat);
        return fetchJson('/api/model-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(built.payload)
        }).then(function () {
          return { status: 'saved', config: snapshot, payload: built.payload, bindingWasUsable: bindingWasUsable };
        });
      }).catch(function (error) {
        if (attempt < 2) return attemptOnce();
        return { status: 'failed', error: error };
      });
    }
    state.ensureModelBusy = attemptOnce().then(function (result) {
      state.ensureModelBusy = null;
      var queued = state.ensureModelQueued;
      state.ensureModelQueued = false;
      if (result.status === 'saved') {
        state.ds.ensureFailed = false;
        consumeJustSignedIn();
        notifyToast('DeepSeek 账号已登录，已自动配置对话模型', false);
        if (forceSignIn || !result.bindingWasUsable) {
          state.reloadScheduled = true;
          storeSet(RELOAD_FLAG_KEY, '1');
          reloadPage(700);
        } else {
          refreshPersonasAfterConfig();
        }
      } else if (result.status === 'skipped') {
        state.ds.ensureFailed = false;
        if (forceSignIn) consumeJustSignedIn();
        if (!state.config && result.config) {
          state.config = result.config;
          updateAccountBanner();
        }
      } else {
        state.ds.ensureFailed = true;
        var message = (result.error && result.error.message) ? String(result.error.message) : '请稍后重试';
        notifyToast('自动配置对话模型失败：' + message + '，请到「模型管理」手动配置', true);
      }
      state.accountSig = '';
      if (state.accountOpen) renderAccountPanel();
      if (queued) ensureDeepSeekAccountModel(state.ds.status);
      return result;
    }, function (error) {
      state.ensureModelBusy = null;
      state.ds.ensureFailed = true;
      notifyToast('自动配置对话模型失败：' + ((error && error.message) || '请稍后重试') + '，请到「模型管理」手动配置', true);
      return { status: 'failed', error: error };
    });
    return state.ensureModelBusy;
  }

  function ensureSignature(status) {
    if (!status || !status.signedIn) return '';
    var proxy = deepSeekProxyBase(status.proxyUrl);
    if (!proxy) return '';
    var ids = [];
    var models = Array.isArray(status.models) ? status.models : [];
    for (var i = 0; i < models.length; i++) {
      var mm = models[i];
      if (mm && mm.id) ids.push(String(mm.id));
      else if (typeof mm === 'string') ids.push(mm);
    }
    return proxy + '|' + ids.join(',');
  }

  function stopAccountPolling() {
    if (state.accountPollTimer) {
      clearInterval(state.accountPollTimer);
      state.accountPollTimer = null;
    }
  }

  function startAccountPolling() {
    stopAccountPolling();
    if (!state.accountOpen) return;
    state.accountPollTimer = setInterval(function () {
      if (!state.accountOpen) {
        stopAccountPolling();
        return;
      }
      if (state.ds.missing) {
        stopAccountPolling();
        return;
      }
      refreshAccountStatus({ silent: true });
    }, 1500);
  }

  function stopLoginWatch() {
    if (state.loginWatchTimer) {
      clearInterval(state.loginWatchTimer);
      state.loginWatchTimer = null;
    }
    state.loginWatchCount = 0;
  }

  function startLoginWatch() {
    stopLoginWatch();
    state.loginWatchCount = 0;
    state.loginWatchTimer = setInterval(function () {
      if (!state.ds.loginPending && !state.ds.pending) {
        stopLoginWatch();
        return;
      }
      if (state.ds.missing) {
        stopLoginWatch();
        return;
      }
      state.loginWatchCount++;
      if (state.loginWatchCount > 160) {
        stopLoginWatch();
        return;
      }
      if (state.accountOpen) return; // panel polling already covers this
      refreshAccountStatus({ silent: true });
    }, 1500);
  }

  function applyAccountStatus(data, options) {
    var ds = state.ds;
    var status = data && typeof data === 'object' ? data : {};
    ds.missing = false;
    ds.loaded = true;
    ds.loading = false;
    ds.loadError = '';
    ds.status = status;
    var nowSignedIn = !!status.signedIn;
    var wasSignedIn = ds.wasSignedIn;
    // If the first status poll itself already reports the just-finished login
    // (or the poll raced ahead of the initial signed-out snapshot), the pending
    // login marker still tells us this was a fresh login rather than an old session.
    var loginJustFinished = !!(
      ds.loginPending || ds.pending || (ds.authStartedAt > 0 && nowSignedIn && wasSignedIn !== true)
    );
    if (nowSignedIn && (wasSignedIn === false || loginJustFinished)) {
      ds.justSignedIn = true;
      storeSet(JUST_SIGNED_KEY, '1');
    } else if (nowSignedIn && storeGet(JUST_SIGNED_KEY) === '1') {
      ds.justSignedIn = true;
    }
    if (!nowSignedIn && wasSignedIn === true) {
      ds.justSignedIn = false;
      storeRemove(JUST_SIGNED_KEY);
    }
    ds.wasSignedIn = nowSignedIn;
    ds.signedIn = nowSignedIn;
    ds.error = status.error ? String(status.error) : '';
    ds.pending = !!status.pending;
    if (ds.signedIn) {
      ds.loginPending = false;
      ds.error = '';
      stopLoginWatch();
    } else if (ds.loginPending && !ds.pending && ds.authStartedAt && Date.now() - ds.authStartedAt > 5000) {
      ds.loginPending = false;
    }
    updateAccountBanner();
    if (state.accountOpen) renderAccountPanel();
    if (ds.signedIn) {
      var sig = ensureSignature(status);
      if (sig && ds.ensureSig !== sig) {
        ds.ensureSig = sig;
        ensureDeepSeekAccountModel(status);
      }
    } else {
      ds.ensureSig = '';
    }
    finishLoginGateIfSignedIn();
    maybeShowLoginGate();
  }

  function markAccountMissing() {
    var ds = state.ds;
    ds.missing = true;
    ds.loaded = true;
    ds.loading = false;
    ds.signedIn = false;
    ds.wasSignedIn = null;
    ds.justSignedIn = false;
    storeRemove(JUST_SIGNED_KEY);
    ds.status = null;
    ds.pending = false;
    ds.loginPending = false;
    ds.error = '';
    ds.ensureSig = '';
    ds.loadError = '';
    stopAccountPolling();
    stopLoginWatch();
    updateAccountBanner();
    if (state.accountOpen) renderAccountPanel();
    maybeShowLoginGate();
  }

  function handleAccountStatusError(error, options) {
    var ds = state.ds;
    if (error && error.status === 404) {
      markAccountMissing();
      return;
    }
    ds.loading = false;
    ds.loadError = (error && error.message) ? String(error.message) : '读取账号状态失败';
    if (state.accountOpen) renderAccountPanel();
    maybeShowLoginGate();
  }

  function refreshAccountStatus(options) {
    var opts = options || {};
    if (state.dsFetching) {
      if (opts.force) state.dsRefetch = opts;
      return Promise.resolve(null);
    }
    if (state.ds.missing && !opts.force) return Promise.resolve(null);
    state.dsFetching = true;
    state.lastStatusRefreshAt = Date.now();
    if (opts.force && !state.ds.status && state.accountOpen) {
      state.ds.loading = true;
      state.ds.actionError = '';
      renderAccountPanel();
    }
    return fetchJson(DS_STATUS_ENDPOINT).then(function (data) {
      state.dsFetching = false;
      applyAccountStatus(data || {}, opts);
      var again = state.dsRefetch;
      state.dsRefetch = null;
      if (again) return refreshAccountStatus(again);
      return data;
    }, function (error) {
      state.dsFetching = false;
      handleAccountStatusError(error, opts);
      var again = state.dsRefetch;
      state.dsRefetch = null;
      if (again) return refreshAccountStatus(again);
      return null;
    });
  }

  function refreshAccountStatusOnReturn() {
    if (!state.dsBootChecked || state.accountOpen || state.dsFetching) return;
    if (state.ds.missing) return;
    var now = Date.now();
    if (now - (state.lastStatusRefreshAt || 0) < 1200) return;
    refreshAccountStatus({ silent: true });
  }

  function ensureAccountBootCheck() {
    if (state.dsBootChecked) return;
    state.dsBootChecked = true;
    // The account is a native WhaleLife service now: a 404 on the account
    // routes (handled by refreshAccountStatus) is the only "unavailable" signal.
    refreshAccountStatus({ silent: true });
  }

  function maybeShowLoginGate() {
    if (state.loginGateChecked || !state.booted) return;
    if (state.consoleMode || location.hash !== '#chat') return;
    var ds = state.ds;
    // Wait for the first account answer so a signed-in launch never flashes
    // the login panel before the persona picker.
    if (!ds.loaded && !ds.loadError && !ds.missing) return;
    state.loginGateChecked = true;
    if (ds.signedIn) return;
    state.loginGatePanel = true;
    state.screen = 'picker';
    storeSet(SCREEN_KEY, 'picker');
    applyScreenClasses();
    openAccountPanel();
  }

  function finishLoginGateIfSignedIn() {
    if (!state.loginGatePanel || !state.ds.signedIn) return;
    state.loginGatePanel = false;
    closeAccountPanel();
    if (location.hash === '#chat' && state.booted) {
      state.screen = 'picker';
      storeSet(SCREEN_KEY, 'picker');
      applyScreenClasses();
      syncChatHeader();
      if (!state.loaded && !state.loading) loadPersonas(false);
    }
  }

  function shouldShowAccountBanner() {
    var ds = state.ds;
    if (state.screen !== 'picker') return false;
    if (!ds.loaded || ds.missing || !ds.status) return false;
    if (ds.signedIn) return false;
    if (!state.config) return false;
    if (hasUsableChatModel(state.config)) return false;
    return true;
  }

  function updateAccountBanner() {
    updateSideAccountEntry();
    var r = state.refs;
    var banner = r.dsBanner;
    if (!banner) return;
    var show = shouldShowAccountBanner();
    banner.hidden = !show;
    var pending = !!(state.ds.loginPending || state.ds.pending);
    if (r.dsBannerLogin) {
      r.dsBannerLogin.disabled = state.ds.busy === 'login';
      r.dsBannerLogin.textContent = state.ds.busy === 'login' ? '正在打开登录页…' : (pending ? '等待登录完成…' : '登录 DeepSeek 账号');
    }
    if (r.dsBannerNote) r.dsBannerNote.hidden = !(show && pending);
  }

  function formatMoney(amount, currency) {
    var text = String(amount == null ? '' : amount).replace(/,/g, '').replace(/^\s+|\s+$/g, '');
    var num = Number(text);
    if (text === '' || !isFinite(num)) return String(amount == null ? '—' : amount);
    var negative = num < 0;
    var fixed = Math.abs(num).toFixed(2);
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var cur = currency ? String(currency).toUpperCase() : '';
    var symbol = cur === 'CNY' || cur === 'RMB' ? '¥' : (cur === 'USD' ? '$' : (cur ? cur + ' ' : ''));
    return (negative ? '-' : '') + symbol + parts.join('.');
  }

  function maskContact(contact) {
    var text = trim(contact);
    if (!text) return '';
    var at = text.indexOf('@');
    if (at > 0) {
      var local = text.slice(0, at);
      var domain = text.slice(at + 1);
      if (!domain) return text.charAt(0) + '***';
      return (local.length > 1 ? local.charAt(0) + '***' : '***') + '@' + domain;
    }
    var digits = text.replace(/\D/g, '');
    if (digits.length >= 7 && /^[+\d\s\-()]+$/.test(text)) {
      return digits.slice(0, 3) + '****' + digits.slice(-4);
    }
    if (text.length <= 2) return text.charAt(0) + '***';
    return text.charAt(0) + '***' + text.charAt(text.length - 1);
  }

  function walletList(source) {
    var list = Array.isArray(source) ? source : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (w == null) continue;
      if (typeof w === 'number' || typeof w === 'string') {
        out.push({ currency: 'CNY', balance: w });
        continue;
      }
      if (typeof w !== 'object') continue;
      var raw = w.balance;
      if (raw == null) raw = w.amount;
      if (raw == null) raw = w.value;
      if (raw == null) raw = w.available;
      if (raw == null) raw = '0';
      out.push({ currency: String(w.currency || w.unit || 'CNY'), balance: raw });
    }
    return out;
  }

  function extractWallets(status) {
    var st = status || {};
    var b = st.balance && typeof st.balance === 'object' ? st.balance : {};
    var normal = b.normal || b.normalWallets || b.normal_wallets || st.normal_wallets || st.normalWallets || [];
    var bonus = b.bonus || b.bonusWallets || b.bonus_wallets || st.bonus_wallets || st.bonusWallets || [];
    var normals = walletList(normal);
    var bonuses = walletList(bonus).filter(function (w) {
      var n = Number(String(w.balance).replace(/,/g, ''));
      return isFinite(n) && n > 0;
    });
    return { normal: normals, bonus: bonuses };
  }

  function accountErrorBlock(message) {
    if (!message) return '';
    return '<div class="ow-account-error" role="alert">' + ico('cloud') + '<span>' + esc(message) + '</span></div>';
  }

  function buildAccountContent() {
    var ds = state.ds;
    if (ds.missing) {
      return '<section class="ow-deploy-card ow-account-card ow-account-missing">' +
          '<h3><span class="ow-deploy-step-tag">!</span>账号服务不可用</h3>' +
          '<p>当前 WhaleLife 版本没有提供 DeepSeek 原生账号服务（接口返回 404）。请确认 WhaleLife 已更新到包含原生账号服务的版本后重试。</p>' +
          '<div class="ow-deploy-actions">' +
            '<button type="button" class="ow-deploy-btn primary" data-ow-account-action="retry">' + ico('refresh') + '<span>重试</span></button>' +
          '</div>' +
        '</section>';
    }
    if (!ds.status && !ds.loaded && ds.loadError) {
      return '<section class="ow-deploy-card ow-account-card ow-account-loading">' +
          '<h3><span class="ow-deploy-step-tag">!</span>账号状态读取失败</h3>' +
          '<p>' + esc(ds.loadError) + '</p>' +
          '<div class="ow-deploy-actions"><button type="button" class="ow-deploy-btn primary" data-ow-account-action="retry">' + ico('refresh') + '<span>重新读取</span></button></div>' +
        '</section>';
    }
    if (!ds.status) {
      return '<section class="ow-deploy-card ow-account-card ow-account-loading">' +
          '<span class="ow-account-spinner"></span><strong>正在读取账号状态…</strong><p>马上就好。</p>' +
        '</section>';
    }
    var st = ds.status;
    if (!ds.signedIn) {
      var pending = !!(ds.loginPending || ds.pending);
      var err = ds.actionError || st.error || ds.loadError || '';
      return '<section class="ow-deploy-hero ow-account-hero">' +
          '<span class="ow-deploy-badge"><i></i>DeepSeek 账号 · 一键开始</span>' +
          '<h3>用 DeepSeek 账号<strong>一键开始</strong></h3>' +
          '<p>登录 DeepSeek 账号后会自动配置对话模型和本地代理，不用手动导入 API Key；余额与模型都由账号统一管理。</p>' +
          '<div class="ow-deploy-chips"><span>自动配置模型</span><span>余额随时查看</span><span>本机保存登录态</span></div>' +
        '</section>' +
        accountErrorBlock(err) +
        (pending ? '<div class="ow-account-pending" role="status"><span class="ow-account-spinner"></span><span>等待完成登录…请在登录窗口中登录 DeepSeek 账号，完成后这里会自动更新。</span></div>' : '') +
        '<div class="ow-account-actions ow-account-actions-single">' +
          '<button type="button" class="ow-deploy-btn primary" data-ow-account-action="login"' + (ds.busy === 'login' ? ' disabled' : '') + '>' + ico('user') + '<span>' + (ds.busy === 'login' ? '正在打开登录页…' : '登录 DeepSeek 账号') + '</span></button>' +
          (pending ? '<button type="button" class="ow-deploy-btn" data-ow-account-action="check">' + ico('refresh') + '<span>我已完成登录，检查状态</span></button>' : '') +
          '<button type="button" class="ow-deploy-btn" data-ow-account-action="models">' + ico('spark') + '<span>已有 API Key？模型管理</span></button>' +
        '</div>' +
        '<p class="ow-account-note">登录后会自动把工作空间对话模型和当前人格模型设为 DeepSeek V4.1F，之后可以在「模型服务」里随时修改。</p>';
    }
    var user = st.user && typeof st.user === 'object' ? st.user : {};
    var name = String(user.name || 'DeepSeek 用户');
    var contact = maskContact(user.contact || '');
    var avatar = String(user.avatarUrl || '');
    var wallets = extractWallets(st);
    var normalHtml = wallets.normal.length
      ? wallets.normal.map(function (w) { return '<span class="ow-account-wallet-main">' + esc(formatMoney(w.balance, w.currency)) + '</span>'; }).join('')
      : '<span class="ow-account-wallet-empty">暂无余额数据</span>';
    var bonusHtml = wallets.bonus.length
      ? '<div class="ow-account-balance-row ow-account-balance-bonus"><span class="ow-account-balance-label">赠金余额</span><span class="ow-account-balance-value">' +
          wallets.bonus.map(function (w) { return '<span class="ow-account-wallet-bonus">' + esc(formatMoney(w.balance, w.currency)) + '</span>'; }).join('') +
        '</span></div>'
      : '';
    var models = Array.isArray(st.models) ? st.models : [];
    var err2 = ds.actionError || st.error || ds.loadError || '';
    return '<section class="ow-deploy-card ow-account-card ow-account-profile-card">' +
        '<div class="ow-account-profile">' +
          '<span class="ow-account-avatar">' +
            '<span class="ow-account-avatar-char">' + esc(initialOf(name)) + '</span>' +
            (avatar ? '<img class="ow-account-avatar-img" src="' + esc(avatar) + '" alt="" referrerpolicy="no-referrer">' : '') +
          '</span>' +
          '<span class="ow-account-profile-info">' +
            '<strong>' + esc(name) + '</strong>' +
            (contact ? '<small>' + esc(contact) + '</small>' : '<small>DeepSeek 账号</small>') +
            '<span class="ow-account-status-pill">已登录</span>' +
          '</span>' +
        '</div>' +
      '</section>' +
      '<section class="ow-deploy-card ow-account-card ow-account-balance-card">' +
        '<div class="ow-account-balance-row">' +
          '<span class="ow-account-balance-label">充值余额</span>' +
          '<span class="ow-account-balance-value">' + normalHtml + '</span>' +
        '</div>' +
        bonusHtml +
        '<p class="ow-account-note">余额来自 DeepSeek 开放平台' + (models.length ? ' · 账号提供 ' + models.length + ' 个可用模型' : '') + '</p>' +
      '</section>' +
      accountErrorBlock(err2) +
      '<div class="ow-account-actions">' +
        '<button type="button" class="ow-deploy-btn primary" data-ow-account-action="recharge">' + ico('download') + '<span>充值</span></button>' +
        '<button type="button" class="ow-deploy-btn" data-ow-account-action="refresh"' + (ds.busy === 'refresh' ? ' disabled' : '') + '>' + ico('refresh') + '<span>' + (ds.busy === 'refresh' ? '刷新中…' : '刷新余额/资料') + '</span></button>' +
        '<button type="button" class="ow-deploy-btn ow-account-logout-btn" data-ow-account-action="logout"' + (ds.busy === 'logout' ? ' disabled' : '') + '>' + ico('close') + '<span>' + (ds.busy === 'logout' ? '退出中…' : '退出登录') + '</span></button>' +
        '<button type="button" class="ow-deploy-btn" data-ow-account-action="models">' + ico('spark') + '<span>管理模型</span></button>' +
      '</div>' +
      (st.proxyUrl ? '<p class="ow-account-note ow-account-proxy">本地代理：<code>' + esc(st.proxyUrl) + '</code></p>' : '');
  }

  function accountMarkup() {
    return '' +
      '<div class="ow-deploy-top">' +
        '<button type="button" class="ow-round-btn ow-deploy-back" id="ow-account-close" aria-label="返回">' + ico('back') + '</button>' +
        '<div class="ow-deploy-heading"><span class="ow-deploy-kicker">DEEPSEEK · ACCOUNT</span><h2 id="ow-account-title">DeepSeek 账号</h2></div>' +
        '<span class="ow-deploy-appver ow-account-pill" id="ow-account-pill">未登录</span>' +
      '</div>' +
      '<div class="ow-deploy-scroll">' +
        '<div id="ow-account-content" class="ow-account-content"></div>' +
      '</div>';
  }

  function renderAccountPanel(force) {
    var screen = $('ow-account-screen');
    if (!screen) return;
    var content = $('ow-account-content');
    var pill = $('ow-account-pill');
    if (!content) return;
    var ds = state.ds;
    var sig = JSON.stringify({
      o: state.accountOpen,
      l: ds.loading,
      ld: ds.loaded,
      m: ds.missing,
      s: ds.status,
      b: ds.busy,
      p: ds.loginPending,
      sp: ds.pending,
      e: ds.actionError,
      le: ds.loadError
    });
    if (!force && sig === state.accountSig && content.innerHTML) return;
    state.accountSig = sig;
    var scroll = screen.querySelector('.ow-deploy-scroll');
    var top = scroll ? scroll.scrollTop : 0;
    var activeAction = '';
    if (doc.activeElement && content.contains(doc.activeElement)) {
      activeAction = doc.activeElement.getAttribute('data-ow-account-action') || '';
    }
    if (pill) {
      var pending = !!(ds.loginPending || ds.pending);
      pill.textContent = ds.missing ? '未加载' : (ds.signedIn ? '已登录' : (pending ? '等待登录' : '未登录'));
      pill.className = 'ow-deploy-appver ow-account-pill' + (ds.signedIn ? ' is-on' : (ds.missing ? ' is-off' : ''));
    }
    content.innerHTML = buildAccountContent();
    if (scroll) scroll.scrollTop = top;
    if (activeAction) {
      var again = content.querySelector('[data-ow-account-action="' + activeAction + '"]');
      if (again && !again.disabled) {
        try { again.focus(); } catch (e) {}
      }
    }
    var img = content.querySelector('.ow-account-avatar-img');
    if (img) {
      img.addEventListener('error', function () {
        img.style.display = 'none';
      });
    }
  }

  function handleAccountActionError(error, prefix) {
    if (error && error.status === 404) {
      markAccountMissing();
      notifyToast('DeepSeek 账号服务不可用', true);
      return;
    }
    var msg = (error && error.message) ? String(error.message) : '请稍后重试';
    state.ds.loading = false;
    state.ds.actionError = prefix + '：' + msg;
    notifyToast(prefix + '：' + msg, true);
    state.accountSig = '';
    renderAccountPanel();
    updateAccountBanner();
  }

  function dsAccountLogin() {
    if (state.ds.busy === 'login') return;
    if (state.ds.missing) {
      notifyToast('DeepSeek 账号服务不可用', true);
      return;
    }
    state.ds.busy = 'login';
    state.ds.actionError = '';
    state.accountSig = '';
    updateAccountBanner();
    renderAccountPanel();
    fetchJson(DS_AUTH_START_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }).then(function (data) {
      state.ds.busy = '';
      if (!data || data.error || typeof data.authorizeUrl !== 'string' || !trim(data.authorizeUrl)) {
        throw new Error((data && data.error) || '登录接口没有返回授权地址');
      }
      state.ds.loginPending = true;
      state.ds.pending = true;
      state.ds.authStartedAt = Date.now();
      var how = openExternalOverlay('login', data.authorizeUrl);
      if (how === 'browser') notifyToast('请在浏览器中完成 DeepSeek 账号登录，完成后回到哦鲸鲸', false);
      else if (how === 'blocked') {
        state.ds.actionError = '无法打开登录窗口，请允许弹窗后再试';
        notifyToast(state.ds.actionError, true);
      }
      state.accountSig = '';
      updateAccountBanner();
      renderAccountPanel();
      startLoginWatch();
    }).catch(function (error) {
      state.ds.busy = '';
      state.ds.loginPending = false;
      state.ds.pending = false;
      stopLoginWatch();
      handleAccountActionError(error, '登录失败');
    });
  }

  function dsRefreshAccount() {
    if (state.ds.busy) return;
    state.ds.busy = 'refresh';
    state.ds.actionError = '';
    state.accountSig = '';
    renderAccountPanel();
    fetchJson(DS_REFRESH_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }).then(function (data) {
      state.ds.busy = '';
      if (data && data.error) throw new Error(data.error);
      state.ds.ensureSig = '';
      state.ds.ensureFailed = false;
      notifyToast('已刷新账号余额与资料', false);
      state.accountSig = '';
      renderAccountPanel();
      return refreshAccountStatus({ force: true });
    }).catch(function (error) {
      state.ds.busy = '';
      handleAccountActionError(error, '刷新失败');
    });
  }

  function dsLogout() {
    if (state.ds.busy) return;
    state.ds.busy = 'logout';
    state.ds.actionError = '';
    state.accountSig = '';
    renderAccountPanel();
    fetchJson(DS_LOGOUT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }).then(function (data) {
      state.ds.busy = '';
      if (data && data.error) throw new Error(data.error);
      state.ds.loginPending = false;
      state.ds.pending = false;
      state.ds.ensureSig = '';
      state.ds.ensureFailed = false;
      stopLoginWatch();
      notifyToast('已退出 DeepSeek 账号', false);
      state.accountSig = '';
      renderAccountPanel();
      return refreshAccountStatus({ force: true });
    }).catch(function (error) {
      state.ds.busy = '';
      handleAccountActionError(error, '退出失败');
    });
  }

  function dsOpenRecharge() {
    var st = state.ds.status || {};
    if (st.signedIn !== true) return;
    var url = (st.links && st.links.topUp) ? String(st.links.topUp) : DS_DEFAULT_TOP_UP;
    var how = openExternalOverlay('recharge', url);
    if (how === 'browser') notifyToast('请在浏览器中完成充值，完成后回到哦鲸鲸刷新余额', false);
    else if (how === 'blocked') notifyToast('无法打开充值页面，请检查弹窗拦截后重试', true);
  }

  function bindAccountEvents(screen) {
    if (!screen || screen.getAttribute('data-ow-bound') === '1') return;
    screen.setAttribute('data-ow-bound', '1');
    screen.addEventListener('click', function (event) {
      if (event.target === screen) {
        closeAccountPanel();
        return;
      }
      var closer = closest(event.target, '#ow-account-close');
      if (closer && screen.contains(closer)) {
        event.preventDefault();
        closeAccountPanel();
        return;
      }
      var btn = closest(event.target, '[data-ow-account-action]');
      if (!btn || !screen.contains(btn) || btn.disabled) return;
      event.preventDefault();
      var action = btn.getAttribute('data-ow-account-action');
      if (action === 'login') dsAccountLogin();
      else if (action === 'models') {
        closeAccountPanel();
        location.hash = '#models';
      } else if (action === 'recharge') dsOpenRecharge();
      else if (action === 'refresh') dsRefreshAccount();
      else if (action === 'logout') dsLogout();
      else if (action === 'retry') {
        state.ds.missing = false;
        state.ds.loading = true;
        state.ds.loadError = '';
        state.ds.actionError = '';
        state.accountSig = '';
        renderAccountPanel();
        refreshAccountStatus({ force: true });
        startAccountPolling();
      } else if (action === 'check') {
        state.ds.actionError = '';
        state.ds.ensureSig = '';
        state.ds.ensureFailed = false;
        refreshAccountStatus({ force: true });
      }
    });
  }

  function ensureAccountScreen() {
    if (!doc.body) return null;
    var screen = $('ow-account-screen');
    if (!screen) {
      screen = doc.createElement('section');
      screen.id = 'ow-account-screen';
      screen.className = 'ow-deploy-screen ow-account-screen';
      screen.setAttribute('role', 'dialog');
      screen.setAttribute('aria-modal', 'true');
      screen.setAttribute('aria-labelledby', 'ow-account-title');
      screen.hidden = true;
      screen.innerHTML = accountMarkup();
      doc.body.appendChild(screen);
    }
    bindAccountEvents(screen);
    return screen;
  }

  function openAccountPanel() {
    closePluginsPanel();
    closeProfile();
    closeSheet();
    pressCancel();
    closeMenu();
    var screen = ensureAccountScreen();
    if (!screen) return;
    state.accountOpen = true;
    screen.hidden = false;
    if (doc.body) doc.body.classList.add('ow-account-open');
    state.accountSig = '';
    renderAccountPanel(true);
    stopLoginWatch();
    refreshAccountStatus({ force: true });
    startAccountPolling();
  }

  function closeAccountPanel() {
    state.accountOpen = false;
    state.loginGatePanel = false;
    var screen = $('ow-account-screen');
    if (screen) screen.hidden = true;
    if (doc.body) doc.body.classList.remove('ow-account-open');
    stopAccountPolling();
    if (state.ds.loginPending || state.ds.pending) startLoginWatch();
  }

  function sponsorMarkup() {
    return '' +
      '<div class="ow-deploy-top">' +
        '<button type="button" class="ow-round-btn ow-deploy-back" id="ow-sponsor-close" aria-label="返回">' + ico('back') + '</button>' +
        '<div class="ow-deploy-heading"><span class="ow-deploy-kicker">SUPPORT · THANK YOU</span><h2 id="ow-sponsor-title">赞助作者</h2></div>' +
        '<span class="ow-deploy-appver ow-account-pill is-on">自愿支持</span>' +
      '</div>' +
      '<div class="ow-deploy-scroll">' +
        '<section class="ow-deploy-hero ow-sponsor-hero">' +
          '<span class="ow-deploy-badge"><i></i>如果它帮到了你</span>' +
          '<h3>给作者的大肥鱼喂点token<strong>感谢支持</strong></h3>' +
          '<p>哦鲸鲸会继续免费维护与更新。下面是作者的支付宝和微信收款码，金额随意，量力而行；赞助是自愿的心意，不提供付费功能或权益。</p>' +
        '</section>' +
        '<section class="ow-deploy-card ow-sponsor-card">' +
          '<div class="ow-sponsor-head"><span class="ow-sponsor-badge is-alipay">支付宝</span><strong>支付宝收款码</strong></div>' +
          '<img class="ow-sponsor-qr" src="/ui/sponsor-alipay.jpg" alt="支付宝收款码：开摆是核心理念" decoding="async">' +
          '<p class="ow-sponsor-hint">打开支付宝「扫一扫」，或截图保存后用相册识别。</p>' +
        '</section>' +
        '<section class="ow-deploy-card ow-sponsor-card">' +
          '<div class="ow-sponsor-head"><span class="ow-sponsor-badge is-wechat">微信支付</span><strong>微信收款码</strong></div>' +
          '<img class="ow-sponsor-qr" src="/ui/sponsor-wechat.webp" alt="微信支付收款码" decoding="async">' +
          '<p class="ow-sponsor-hint">打开微信「扫一扫」，或截图保存后从相册识别。</p>' +
        '</section>' +
        '<section class="ow-deploy-card ow-sponsor-note-card">' +
          '<p>请核对收款人名称后再付款；收款码只用于自愿赞助，不支持退款，也不代表购买任何服务或功能。感谢你的支持！</p>' +
        '</section>' +
      '</div>';
  }

  function ensureSponsorScreen() {
    if (!doc.body) return null;
    var screen = $('ow-sponsor-screen');
    if (!screen) {
      screen = doc.createElement('section');
      screen.id = 'ow-sponsor-screen';
      screen.className = 'ow-deploy-screen ow-sponsor-screen';
      screen.setAttribute('role', 'dialog');
      screen.setAttribute('aria-modal', 'true');
      screen.setAttribute('aria-labelledby', 'ow-sponsor-title');
      screen.hidden = true;
      screen.innerHTML = sponsorMarkup();
      doc.body.appendChild(screen);
      var close = $('ow-sponsor-close');
      if (close) close.addEventListener('click', closeSponsorPanel);
    }
    return screen;
  }

  function openSponsorPanel() {
    var screen = ensureSponsorScreen();
    if (!screen) return;
    state.sponsorOpen = true;
    screen.hidden = false;
    if (doc.body) doc.body.classList.add('ow-sponsor-open');
  }

  function closeSponsorPanel() {
    state.sponsorOpen = false;
    var screen = $('ow-sponsor-screen');
    if (screen) screen.hidden = true;
    if (doc.body) doc.body.classList.remove('ow-sponsor-open');
  }

  /* ------------------------------------------------------------------------
   * Plugin management panel
   * ---------------------------------------------------------------------- */

  function pluginStatusInfo(p) {
    var status = String((p && p.status) || '').toLowerCase();
    var map = {
      active: { label: '运行中', cls: 'is-active' },
      stopped: { label: '已停用', cls: 'is-stopped' },
      failed: { label: '失败', cls: 'is-failed' },
      blocked: { label: '等待依赖', cls: 'is-blocked' },
      loading: { label: '加载中', cls: 'is-loading' }
    };
    return map[status] || { label: status || '未知状态', cls: 'is-unknown' };
  }

  function pluginNameById(id) {
    var pl = state.pl;
    var plugins = pl.status && Array.isArray(pl.status.plugins) ? pl.status.plugins : [];
    for (var i = 0; i < plugins.length; i++) {
      if (plugins[i] && String(plugins[i].id) === String(id)) {
        return String(plugins[i].name || plugins[i].displayName || plugins[i].id);
      }
    }
    return id ? String(id) : '';
  }

  function renderPluginItem(p) {
    if (!p || typeof p !== 'object') return '';
    var id = String(p.id || '');
    var name = String(p.name || p.displayName || p.title || id || '未命名插件');
    var version = p.version ? String(p.version) : '';
    var desc = p.description ? String(p.description) : '';
    var error = p.error ? String(p.error) : '';
    var info = pluginStatusInfo(p);
    var builtin = p.builtin === true;
    var busy = !!state.pl.busy && state.pl.busy === id;
    var locked = !!state.pl.busy;
    var loading = String(p.status || '') === 'loading';
    var running = String(p.status || '') === 'active';
    var toggleAction = running ? 'stop' : 'start';
    var toggleLabel = running ? '停用' : '启用';
    var actions = '';
    if (!builtin && id) {
      actions = '<div class="ow-plugin-actions">' +
        '<button type="button" class="ow-plugin-btn is-tonal" data-ow-plugin-action="reload" data-plugin-id="' + esc(id) + '"' + ((locked || loading) ? ' disabled' : '') + '>' + ico('refresh') + '<span>' + (busy ? '处理中…' : '重载') + '</span></button>' +
        '<button type="button" class="ow-plugin-btn ' + (toggleAction === 'start' ? 'is-primary' : 'is-danger') + '" data-ow-plugin-action="' + toggleAction + '" data-plugin-id="' + esc(id) + '"' + ((locked || loading) ? ' disabled' : '') + '><span>' + toggleLabel + '</span></button>' +
      '</div>';
    }
    return '<article class="ow-plugin-item' + (builtin ? ' is-builtin' : '') + '" data-ow-plugin-item="' + esc(id) + '">' +
      '<div class="ow-plugin-head">' +
        '<div class="ow-plugin-title">' +
          '<strong>' + esc(name) + '</strong>' +
          (version ? '<span class="ow-plugin-ver">v' + esc(version) + '</span>' : '') +
          (builtin ? '<span class="ow-plugin-builtin-tag">内置</span>' : '') +
          '<code class="ow-plugin-id">' + esc(id) + '</code>' +
        '</div>' +
        '<span class="ow-plugin-badge ' + info.cls + '">' + esc(info.label) + '</span>' +
      '</div>' +
      (desc ? '<p class="ow-plugin-desc">' + esc(desc) + '</p>' : '') +
      (error ? '<p class="ow-plugin-error" role="alert">' + esc(error) + '</p>' : '') +
      actions +
    '</article>';
  }

  function pluginsMarkup() {
    return '' +
      '<div class="ow-deploy-top">' +
        '<button type="button" class="ow-round-btn ow-deploy-back" id="ow-plugins-close" aria-label="返回">' + ico('back') + '</button>' +
        '<div class="ow-deploy-heading"><span class="ow-deploy-kicker">PLUGINS · LOCAL</span><h2 id="ow-plugins-title">插件管理</h2></div>' +
        '<span class="ow-deploy-appver" id="ow-plugins-count">—</span>' +
      '</div>' +
      '<div class="ow-deploy-scroll">' +
        '<section class="ow-deploy-card ow-plugins-install">' +
          '<h3><span class="ow-deploy-step-tag">ZIP</span>安装 / 更新插件包</h3>' +
          '<p>支持包含 <code>plugin.yaml</code> + <code>index.ts</code> 的 ZIP（根目录或单一顶层文件夹）；更新会保留插件 <code>data/</code>；小更新直接装插件，无需重装 App。</p>' +
          '<div class="ow-deploy-actions">' +
            '<button type="button" class="ow-deploy-btn primary" id="ow-plugins-install-btn">' + ico('download') + '<span id="ow-plugins-install-text">安装 / 更新插件包（ZIP）</span></button>' +
          '</div>' +
          '<div class="ow-plugins-install-status" id="ow-plugins-install-status" role="status" hidden></div>' +
        '</section>' +
        '<div class="ow-deploy-status" id="ow-plugins-note" role="status" hidden></div>' +
        '<div id="ow-plugins-list" class="ow-plugins-list"></div>' +
        '<section class="ow-deploy-card ow-plugins-pages" id="ow-plugins-pages-card" hidden>' +
          '<h3>插件页面</h3>' +
          '<div class="ow-plugins-pages" id="ow-plugins-pages"></div>' +
        '</section>' +
      '</div>';
  }

  function renderPluginsPanel(force) {
    var screen = $('ow-plugins-screen');
    if (!screen) return;
    var pl = state.pl;
    var plugins = pl.status && Array.isArray(pl.status.plugins) ? pl.status.plugins : [];
    var pages = pl.status && Array.isArray(pl.status.pluginPages) ? pl.status.pluginPages : [];
    var sig = JSON.stringify({
      l: pl.loading,
      e: pl.error,
      p: plugins,
      g: pages,
      b: pl.busy,
      i: pl.installBusy,
      n: pl.installNote,
      ie: pl.installError
    });
    if (!force && sig === state.pluginsSig) return;
    state.pluginsSig = sig;
    var countEl = $('ow-plugins-count');
    var listEl = $('ow-plugins-list');
    var noteEl = $('ow-plugins-note');
    var pagesCard = $('ow-plugins-pages-card');
    var pagesEl = $('ow-plugins-pages');
    var installBtn = $('ow-plugins-install-btn');
    var installText = $('ow-plugins-install-text');
    var installStatus = $('ow-plugins-install-status');
    var activeCount = 0;
    for (var i = 0; i < plugins.length; i++) {
      if (plugins[i] && plugins[i].status === 'active') activeCount++;
    }
    if (countEl) countEl.textContent = plugins.length ? (activeCount + ' / ' + plugins.length + ' 运行中') : '—';
    if (installBtn) installBtn.disabled = !!pl.installBusy;
    if (installText) installText.textContent = pl.installBusy ? '安装中…' : '安装 / 更新插件包（ZIP）';
    if (installStatus) {
      if (pl.installNote) {
        installStatus.hidden = false;
        installStatus.textContent = pl.installNote;
        installStatus.className = 'ow-plugins-install-status' + (pl.installError ? ' is-error' : '');
      } else {
        installStatus.hidden = true;
        installStatus.textContent = '';
        installStatus.className = 'ow-plugins-install-status';
      }
    }
    if (noteEl) {
      if (pl.error) {
        noteEl.hidden = false;
        noteEl.textContent = '读取插件列表失败：' + pl.error;
        noteEl.className = 'ow-deploy-status is-error';
      } else {
        noteEl.hidden = true;
        noteEl.textContent = '';
        noteEl.className = 'ow-deploy-status';
      }
    }
    if (listEl) {
      if (pl.loading && !pl.status) {
        listEl.innerHTML = '<div class="ow-deploy-card ow-plugin-empty"><span class="ow-account-spinner"></span><strong>正在读取插件列表…</strong></div>';
      } else if (!plugins.length) {
        listEl.innerHTML = '<div class="ow-deploy-card ow-plugin-empty"><strong>没有发现已安装的插件</strong><p>可以点击上方按钮安装包含 plugin.yaml + index.ts 的 ZIP 插件包。</p></div>';
      } else {
        var html = '';
        for (var j = 0; j < plugins.length; j++) html += renderPluginItem(plugins[j]);
        listEl.innerHTML = html;
      }
    }
    if (pagesCard && pagesEl) {
      var activeIds = {};
      for (var k = 0; k < plugins.length; k++) {
        if (plugins[k] && plugins[k].id && plugins[k].status === 'active') activeIds[String(plugins[k].id)] = true;
      }
      var visible = [];
      for (var m = 0; m < pages.length; m++) {
        var page = pages[m];
        if (!page || !page.path) continue;
        if (page.owner && !activeIds[String(page.owner)]) continue;
        visible.push(page);
      }
      if (visible.length) {
        pagesCard.hidden = false;
        var phtml = '';
        for (var n = 0; n < visible.length; n++) {
          var pg = visible[n];
          var title = String(pg.title || pg.name || pg.owner || '插件页面');
          phtml += '<a class="ow-plugin-page-link" href="#extension:' + esc(encodeURIComponent(String(pg.path))) + '" data-ow-plugin-page="' + esc(String(pg.path)) + '">' + ico('puzzle') + '<span>' + esc(title) + '</span></a>';
        }
        pagesEl.innerHTML = phtml;
      } else {
        pagesCard.hidden = true;
        pagesEl.innerHTML = '';
      }
    }
  }

  function refreshPlugins() {
    if (state.pluginsFetching) {
      state.pluginsRefetch = true;
      return Promise.resolve();
    }
    state.pluginsFetching = true;
    var pl = state.pl;
    if (!pl.status) {
      pl.loading = true;
      renderPluginsPanel();
    }
    return fetchJson('/api/status').then(function (data) {
      state.pluginsFetching = false;
      pl.status = data && typeof data === 'object' ? data : {};
      if (pl.status && Array.isArray(pl.status.plugins)) applyMinimalPluginList(pl.status.plugins);
      pl.loading = false;
      pl.error = '';
      renderPluginsPanel();
      if (state.pluginsRefetch) {
        state.pluginsRefetch = false;
        refreshPlugins();
      }
      return data;
    }, function (error) {
      state.pluginsFetching = false;
      pl.loading = false;
      pl.error = (error && error.message) ? String(error.message) : '请稍后重试';
      renderPluginsPanel();
      if (state.pluginsRefetch) {
        state.pluginsRefetch = false;
        refreshPlugins();
      }
      return null;
    });
  }

  function doPluginAction(id, action) {
    if (!id || !action || state.pl.busy) return;
    state.pl.busy = id;
    state.pluginsSig = '';
    renderPluginsPanel();
    fetchJson('/api/plugin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: id, action: action })
    }).then(function () {
      state.pl.busy = '';
      var name = pluginNameById(id);
      var verb = action === 'stop' ? '已停用 ' : (action === 'reload' ? '已重载 ' : '已启用 ');
      notifyToast(verb + name, false);
      state.pluginsSig = '';
      renderPluginsPanel();
      refreshPlugins();
    }, function (error) {
      state.pl.busy = '';
      notifyToast('插件操作失败：' + ((error && error.message) || '请稍后重试'), true);
      state.pluginsSig = '';
      renderPluginsPanel();
      refreshPlugins();
    });
  }

  function handlePluginInstallEvent(ev) {
    if (state.pluginInstallTimer) {
      clearTimeout(state.pluginInstallTimer);
      state.pluginInstallTimer = null;
    }
    var pl = state.pl;
    pl.installBusy = false;
    refreshMinimalPluginState();
    var id = ev && ev.id ? String(ev.id) : '';
    var ok = !!(ev && ev.ok);
    if (!ok) {
      var err = (ev && ev.error) ? String(ev.error) : '安装未完成';
      pl.installNote = '安装失败：' + err;
      pl.installError = true;
      notifyToast('插件安装失败：' + err, true);
      state.pluginsSig = '';
      renderPluginsPanel();
      if (state.pluginsOpen) refreshPlugins();
      return;
    }
    var localName = pluginNameById(id) || id || '插件';
    var updated = !!(ev && ev.updated);
    var restartRequired = !!(ev && ev.restartRequired);
    var version = ev && ev.version ? String(ev.version) : '';
    function finishRestart() {
      if (!restartRequired) return;
      var msg = '新插件已安装，正在重启本地服务…';
      pl.installNote = msg;
      pl.installError = false;
      notifyToast(msg, false);
      state.pluginsSig = '';
      renderPluginsPanel();
      var restarted = callNative('restartRuntime', []);
      if (!restarted) {
        var manual = '新插件已安装，请手动重启 WhaleLife 本地服务后生效';
        pl.installNote = manual;
        notifyToast(manual, false);
        state.pluginsSig = '';
        renderPluginsPanel();
      }
    }
    function finishInstalled() {
      if (updated) return;
      var done = '已安装 ' + (version ? localName + ' v' + version : localName);
      pl.installNote = done;
      pl.installError = false;
      notifyToast(done, false);
      state.pluginsSig = '';
      renderPluginsPanel();
      refreshPlugins();
    }
    if (updated && id) {
      pl.installNote = '已更新，正在重载…';
      pl.installError = false;
      state.pluginsSig = '';
      renderPluginsPanel();
      fetchJson('/api/plugin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: id, action: 'reload' })
      }).then(function () {
        var name = pluginNameById(id) || localName;
        pl.installNote = '已更新并重载 ' + name;
        pl.installError = false;
        notifyToast('已更新并重载 ' + name, false);
        state.pluginsSig = '';
        renderPluginsPanel();
        refreshPlugins();
        finishRestart();
      }, function (error) {
        var errMsg = '已更新，但重载失败：' + ((error && error.message) || '请稍后重试');
        pl.installNote = errMsg;
        pl.installError = true;
        notifyToast(errMsg, true);
        state.pluginsSig = '';
        renderPluginsPanel();
        refreshPlugins();
        finishRestart();
      });
    } else {
      finishInstalled();
      finishRestart();
    }
  }

  function addThemeFromPanel() {
    var native = window.OhWhaleNative;
    if (!native || typeof native.pickPluginZip !== 'function') {
      notifyToast('当前环境不支持安装主题插件包', true);
      return;
    }
    if (state.pl.installBusy) {
      notifyToast('正在等待上一个插件包的安装结果', true);
      return;
    }
    notifyToast('请选择主题插件 ZIP（含 plugin.yaml 与 theme/theme.json）', false);
    closeThemePanel();
    ensurePluginsScreen();
    dsPluginInstallClick();
  }

  function dsPluginInstallClick() {
    if (state.pl.installBusy) return;
    var pl = state.pl;
    var native = window.OhWhaleNative;
    if (!native || typeof native.pickPluginZip !== 'function') {
      var msg = '当前环境不支持本地安装插件包';
      pl.installNote = msg;
      pl.installError = true;
      notifyToast(msg, true);
      state.pluginsSig = '';
      renderPluginsPanel();
      return;
    }
    pl.installBusy = true;
    pl.installNote = '安装中…请选择要安装或更新的插件 ZIP 包';
    pl.installError = false;
    state.pluginsSig = '';
    renderPluginsPanel();
    if (state.pluginInstallTimer) clearTimeout(state.pluginInstallTimer);
    state.pluginInstallTimer = setTimeout(function () {
      if (!pl.installBusy) return;
      pl.installBusy = false;
      pl.installNote = '没有收到安装结果，请重试（若已安装成功，可重新打开面板查看）';
      pl.installError = true;
      notifyToast('没有收到安装结果，请重试', true);
      state.pluginsSig = '';
      renderPluginsPanel();
    }, 180000);
    function fail(error) {
      if (!pl.installBusy) return;
      if (state.pluginInstallTimer) {
        clearTimeout(state.pluginInstallTimer);
        state.pluginInstallTimer = null;
      }
      pl.installBusy = false;
      var err = (error && error.message) ? String(error.message) : String(error || '请稍后重试');
      pl.installNote = '安装失败：' + err;
      pl.installError = true;
      notifyToast('插件安装失败：' + err, true);
      state.pluginsSig = '';
      renderPluginsPanel();
    }
    try {
      var result = native.pickPluginZip();
      if (result && typeof result.then === 'function') {
        result.then(null, fail);
      } else if (result === false) {
        if (state.pluginInstallTimer) {
          clearTimeout(state.pluginInstallTimer);
          state.pluginInstallTimer = null;
        }
        pl.installBusy = false;
        pl.installNote = '已取消选择插件包';
        pl.installError = false;
        state.pluginsSig = '';
        renderPluginsPanel();
      } else if (typeof result === 'string' && /^ERR|^ERROR|^error|失败/.test(result)) {
        fail(new Error(result));
      }
    } catch (error) {
      fail(error);
    }
  }

  // 右侧“我的”抽屉里的本地插件入口：只借用现有 ZIP 安装器，不重新展开
  // 旧的插件管理面板。主题插件就是普通 WhaleLife 插件，安装后到“主题风格”选择。
  function installPluginZipFromDrawer() {
    var native = window.OhWhaleNative;
    if (!native || typeof native.pickPluginZip !== 'function') {
      notifyToast('当前环境不支持本地安装插件包', true);
      return;
    }
    ensurePluginsScreen();
    dsPluginInstallClick();
  }

  function bindPluginsEvents(screen) {
    if (!screen || screen.getAttribute('data-ow-bound') === '1') return;
    screen.setAttribute('data-ow-bound', '1');
    screen.addEventListener('click', function (event) {
      if (event.target === screen) {
        closePluginsPanel();
        return;
      }
      if (closest(event.target, '#ow-plugins-close')) {
        closePluginsPanel();
        return;
      }
      if (closest(event.target, '#ow-plugins-install-btn')) {
        dsPluginInstallClick();
        return;
      }
      var pageLink = closest(event.target, '[data-ow-plugin-page]');
      if (pageLink && screen.contains(pageLink)) {
        event.preventDefault();
        var path = pageLink.getAttribute('data-ow-plugin-page') || '';
        closePluginsPanel();
        try { location.hash = 'extension:' + encodeURIComponent(path); } catch (e) {}
        return;
      }
      var actionBtn = closest(event.target, '[data-ow-plugin-action]');
      if (actionBtn && screen.contains(actionBtn)) {
        if (actionBtn.disabled) return;
        event.preventDefault();
        doPluginAction(actionBtn.getAttribute('data-plugin-id'), actionBtn.getAttribute('data-ow-plugin-action'));
      }
    });
  }

  function ensurePluginsScreen() {
    if (!doc.body) return null;
    var screen = $('ow-plugins-screen');
    if (!screen) {
      screen = doc.createElement('section');
      screen.id = 'ow-plugins-screen';
      screen.className = 'ow-deploy-screen ow-plugins-screen';
      screen.setAttribute('role', 'dialog');
      screen.setAttribute('aria-modal', 'true');
      screen.setAttribute('aria-labelledby', 'ow-plugins-title');
      screen.hidden = true;
      screen.innerHTML = pluginsMarkup();
      doc.body.appendChild(screen);
    }
    bindPluginsEvents(screen);
    return screen;
  }

  function openPluginsPanel() {
    closeAccountPanel();
    closeProfile();
    closeSheet();
    pressCancel();
    closeMenu();
    var screen = ensurePluginsScreen();
    if (!screen) return;
    state.pluginsOpen = true;
    screen.hidden = false;
    if (doc.body) doc.body.classList.add('ow-plugins-open');
    state.pluginsSig = '';
    renderPluginsPanel(true);
    refreshPlugins();
  }

  function closePluginsPanel() {
    state.pluginsOpen = false;
    var screen = $('ow-plugins-screen');
    if (screen) screen.hidden = true;
    if (doc.body) doc.body.classList.remove('ow-plugins-open');
  }

  /* ------------------------------------------------------------------------
   * Native bridge events (registered once via window.OhWhale.onNativeEvent)
   * ---------------------------------------------------------------------- */

  function onNativeOverlayClosed() {
    state.ds.ensureSig = '';
    state.ds.ensureFailed = false;
    refreshAccountStatus({ force: true, silent: true });
  }

  function onNativeRuntimeRestarted() {
    state.dsBootChecked = true;
    state.ds.missing = false;
    state.ds.loaded = false;
    state.ds.ensureSig = '';
    state.ds.ensureFailed = false;
    refreshAccountStatus({ force: true, silent: true });
    refreshMinimalPluginState();
    refreshComposerModelConfig(true);
    applyComposerChipsUI();
    updateExtensionPageClass();
    if (state.pluginsOpen) refreshPlugins();
  }

  function handleNativeEvent(payload) {
    var events = [];
    function push(item) {
      if (item == null) return;
      if (typeof item === 'string') {
        var text = trim(item);
        if (!text) return;
        try { push(JSON.parse(text)); } catch (e) {}
        return;
      }
      if (Object.prototype.toString.call(item) === '[object Array]') {
        for (var i = 0; i < item.length; i++) push(item[i]);
        return;
      }
      if (typeof item === 'object') events.push(item);
    }
    push(payload);
    for (var e = 0; e < events.length; e++) {
      var ev = events[e];
      var type = ev.type || ev.event || '';
      if (type === 'overlay-closed') {
        onNativeOverlayClosed(ev);
      } else if (type === 'runtime-restarted') {
        onNativeRuntimeRestarted(ev);
      } else if (type === 'plugin-install') {
        handlePluginInstallEvent(ev);
      } else if (type === 'tts') {
        if (String(ev.status || '') === 'error') {
          var ttsMessage = trim(ev.message || '') || '请稍后重试';
          notifyToast('转语音失败：' + ttsMessage, true);
        }
      }
    }
    return true;
  }

  function findPersona(id) {
    for (var i = 0; i < state.personas.length; i++) {
      if (state.personas[i].id === id) return state.personas[i];
    }
    return null;
  }

  function modelLabelFor(persona) {
    var cfg = state.config || {};
    var id = (persona && persona.model) || (cfg.bindings && cfg.bindings.chat) || '';
    var models = cfg.models || [];
    for (var i = 0; i < models.length; i++) {
      if (models[i] && models[i].id === id) {
        return String(models[i].name || models[i].model || '');
      }
    }
    return '';
  }

  function currentPersonaName() {
    var heading = doc.querySelector('.chat-header h3');
    if (heading && trim(heading.textContent)) return trim(heading.textContent);
    return state.activeName || '鲸鲸';
  }

  function currentPersona() {
    var name = currentPersonaName();
    for (var i = 0; i < state.personas.length; i++) {
      if (state.personas[i].name === name) return state.personas[i];
    }
    var active = findPersona(state.activeId);
    if (active) return active;
    return { id: state.activeId || 'whale', name: name };
  }

  function personaByIdOrName(value) {
    var key = trim(value);
    if (!key) return null;
    for (var i = 0; i < state.personas.length; i++) {
      if (String(state.personas[i].id) === key || String(state.personas[i].name) === key) return state.personas[i];
    }
    return null;
  }

  function personaAvatarUrl(persona) {
    if (!persona) return '';
    var id = String(persona.id || '');
    return id && state.personaAvatars ? (state.personaAvatars[id] || '') : '';
  }

  function paintUserAvatarElement(el) {
    if (!el) return;
    var avatar = state.profile && state.profile.avatar ? state.profile.avatar : '';
    if (el.__owAvatarKind === 'user' && el.__owAvatarSrc === avatar) return;
    el.innerHTML = '';
    if (avatar) {
      var img = doc.createElement('img');
      img.className = 'ow-avatar-img';
      img.src = avatar;
      img.alt = '';
      el.appendChild(img);
      el.classList.add('ow-avatar-has-img');
    } else {
      el.innerHTML = ico('user');
      el.classList.remove('ow-avatar-has-img');
    }
    el.classList.add('ow-avatar-only', 'ow-clickable-avatar');
    el.__owAvatarKind = 'user';
    el.__owAvatarSrc = avatar;
    el.setAttribute('aria-label', '打开我的');
    el.setAttribute('title', '我的');
  }

  function paintPersonaAvatarElement(el, persona, fallbackChar) {
    if (!el) return;
    var p = persona || {};
    var id = String(p.id || '');
    var avatar = personaAvatarUrl(p);
    if (el.__owAvatarKind === 'persona:' + id && el.__owAvatarSrc === avatar) return;
    el.innerHTML = '';
    el.classList.remove('ow-avatar-has-img');
    el.classList.remove('ow-avatar-whale');
    if (avatar) {
      var img = doc.createElement('img');
      img.className = 'ow-avatar-img';
      img.src = avatar;
      img.alt = '';
      el.appendChild(img);
      el.classList.add('ow-avatar-has-img');
    } else {
      var span = doc.createElement('span');
      span.className = 'ow-avatar-char ow-avatar-whale';
      span.innerHTML = WHALE_MARK;
      el.appendChild(span);
      el.classList.add('ow-avatar-whale');
    }
    el.__owAvatarKind = 'persona:' + id;
    el.__owAvatarSrc = avatar;
  }

  function syncMessageAvatars(root) {
    if (!root) return;
    var messages = root.querySelectorAll('.message');
    for (var i = 0; i < messages.length; i++) {
      var message = messages[i];
      var avatar = message.querySelector('.mini-avatar');
      if (!avatar) continue;
      if (message.classList.contains('error')) continue;
      if (message.classList.contains('user')) {
        paintUserAvatarElement(avatar);
        continue;
      }
      var title = avatar.getAttribute('title') || '';
      var persona = personaByIdOrName(title) || currentPersona();
      paintPersonaAvatarElement(avatar, persona, initialOf(persona.name || title));
    }
  }

  function syncConsolePersonaAvatars() {
    if (!doc.body || !doc.body.classList.contains('ow-console-mode')) return;
    var buttons = doc.querySelectorAll('#content .persona-list button[data-persona]');
    for (var i = 0; i < buttons.length; i++) {
      var button = buttons[i];
      var id = String(button.getAttribute('data-persona') || '');
      if (!id) continue;
      var avatar = button.querySelector('.avatar');
      if (!avatar) continue;
      var fallback = avatar.getAttribute('data-ow-fallback');
      if (fallback === null) {
        fallback = initialOf(trim(avatar.textContent || '') || '人');
        avatar.setAttribute('data-ow-fallback', fallback);
      }
      var persona = findPersona(id) || { id: id, name: fallback };
      var url = personaAvatarUrl(persona);
      var sig = id + '|' + url;
      if (avatar.__owConsoleAvatarSig !== sig || !avatar.querySelector('.ow-avatar-camera')) {
        avatar.innerHTML = '';
        avatar.classList.remove('ow-avatar-whale');
        if (url) {
          var img = doc.createElement('img');
          img.className = 'ow-avatar-img';
          img.src = url;
          img.alt = '';
          avatar.appendChild(img);
          avatar.classList.add('ow-avatar-has-img');
        } else {
          var whale = doc.createElement('span');
          whale.className = 'ow-avatar-char ow-avatar-whale';
          whale.innerHTML = WHALE_MARK;
          avatar.appendChild(whale);
          avatar.classList.remove('ow-avatar-has-img');
          avatar.classList.add('ow-avatar-whale');
        }
        var camera = doc.createElement('i');
        camera.className = 'ow-avatar-camera';
        camera.innerHTML = ico('camera');
        avatar.appendChild(camera);
        avatar.__owConsoleAvatarSig = sig;
      }
      avatar.classList.add('ow-avatar-editable');
      avatar.setAttribute('data-ow-persona-avatar', id);
      avatar.setAttribute('title', '更换头像');
    }
  }

  function syncGlobalAvatars() {
    var topAvatar = doc.querySelector('#shell .topbar .avatar');
    if (topAvatar) paintUserAvatarElement(topAvatar);
    syncMessageAvatars($('messages'));
    syncConsolePersonaAvatars();
    if (state.refs.chatMeAvatar) paintUserAvatarElement(state.refs.chatMeAvatar);
    if (state.refs.chatAvatar) {
      paintPersonaAvatarElement(state.refs.chatAvatar, currentPersona(), initialOf(currentPersonaName()));
    }
  }

  function refreshPersonaAvatarViews() {
    var list = state.refs.list;
    var previousTop = list ? list.scrollTop : 0;
    renderList();
    if (list) list.scrollTop = previousTop;
    syncChatHeader();
    syncGlobalAvatars();
  }

  function setAvatarTint(node, tint) {
    if (!node) return;
    for (var i = 0; i < 6; i++) node.classList.remove('ow-tint-' + i);
    node.classList.add('ow-tint-' + tint);
  }

  function syncChatHeader() {
    var r = state.refs;
    if (!r.chatName) return;
    var name = currentPersonaName();
    var persona = currentPersona();
    if (r.chatName.textContent !== name) r.chatName.textContent = name;
    var initial = initialOf(name);
    paintPersonaAvatarElement(r.chatAvatar, persona, initial);
    var tint = tintOf(persona);
    if (!r.chatAvatar.classList.contains('ow-tint-' + tint)) setAvatarTint(r.chatAvatar, tint);
    var model = modelLabelFor(persona);
    var sub = model ? ('在线 · ' + model) : 'AI 陪伴在线';
    if (r.chatSub.textContent !== sub) r.chatSub.textContent = sub;
    if (state.booted) {
      try {
        doc.title = APP_NAME;
      } catch (e) {}
    }
  }

  function renderList() {
    var r = state.refs;
    if (!r.list) return;
    updateAccountBanner();
    var total = state.personas.length;
    var q = trim(state.search).toLowerCase();

    if (state.loading && !state.loaded) {
      if (r.count) r.count.textContent = '···';
      r.list.classList.add('is-static');
      r.list.innerHTML = '' +
        '<div class="ow-skeleton-row"><span class="ow-skel ow-skel-avatar"></span><span class="ow-skel-lines"><i class="ow-skel ow-skel-line w70"></i><i class="ow-skel ow-skel-line w45"></i></span><span class="ow-skel ow-skel-dot"></span></div>' +
        '<div class="ow-skeleton-row"><span class="ow-skel ow-skel-avatar"></span><span class="ow-skel-lines"><i class="ow-skel ow-skel-line w55"></i><i class="ow-skel ow-skel-line w35"></i></span><span class="ow-skel ow-skel-dot"></span></div>' +
        '<div class="ow-skeleton-row"><span class="ow-skel ow-skel-avatar"></span><span class="ow-skel-lines"><i class="ow-skel ow-skel-line w65"></i><i class="ow-skel ow-skel-line w40"></i></span><span class="ow-skel ow-skel-dot"></span></div>' +
        '<div class="ow-skeleton-row"><span class="ow-skel ow-skel-avatar"></span><span class="ow-skel-lines"><i class="ow-skel ow-skel-line w50"></i><i class="ow-skel ow-skel-line w30"></i></span><span class="ow-skel ow-skel-dot"></span></div>';
      r.list.scrollTop = 0;
      return;
    }

    if (state.loadError && !total) {
      if (r.count) r.count.textContent = '—';
      r.list.classList.add('is-static');
      r.list.innerHTML = '' +
        '<div class="ow-state">' +
          '<span class="ow-state-ico">' + ico('cloud') + '</span>' +
          '<strong>人格列表没有加载出来</strong>' +
          '<p>' + esc(state.loadError) + '</p>' +
          '<button type="button" class="ow-state-btn" data-ow-retry>' + ico('refresh') + '<span>重新加载</span></button>' +
        '</div>';
      r.list.scrollTop = 0;
      return;
    }

    if (!total) {
      if (r.count) r.count.textContent = '0 位';
      r.list.classList.add('is-static');
      r.list.innerHTML = '' +
        '<div class="ow-state">' +
          '<span class="ow-state-ico">' + ico('spark') + '</span>' +
          '<strong>还没有 AI 人格</strong>' +
          '<p>在 WhaleLife 控制台的「人格配置」里新建人格，再点右上角刷新。</p>' +
          '<button type="button" class="ow-state-btn" data-ow-retry>' + ico('refresh') + '<span>刷新看看</span></button>' +
        '</div>';
      r.list.scrollTop = 0;
      return;
    }

    var indexed = [];
    for (var i = 0; i < state.personas.length; i++) {
      var p = state.personas[i];
      if (q && String(p.name).toLowerCase().indexOf(q) < 0 && String(p.id).toLowerCase().indexOf(q) < 0) continue;
      indexed.push({ p: p, i: i });
    }
    indexed.sort(function (a, b) {
      var aa = a.p.id === state.activeId ? 0 : 1;
      var bb = b.p.id === state.activeId ? 0 : 1;
      return aa - bb || a.i - b.i;
    });
    if (r.count) {
      r.count.textContent = q ? (indexed.length + ' / ' + total + ' 位') : (total + ' 位');
    }

    if (!indexed.length) {
      r.list.classList.add('is-static');
      r.list.innerHTML = '' +
        '<div class="ow-state ow-state-search">' +
          '<span class="ow-state-ico">' + ico('search') + '</span>' +
          '<strong>没有找到「' + esc(trim(state.search)) + '」</strong>' +
          '<p>换个关键词试试，或者清空搜索查看全部人格。</p>' +
          '<button type="button" class="ow-state-btn" data-ow-clear-search>' + ico('close') + '<span>清空搜索</span></button>' +
        '</div>';
      r.list.scrollTop = 0;
      return;
    }

    r.list.classList.remove('is-static');
    var html = '';
    for (var n = 0; n < indexed.length; n++) {
      var item = indexed[n].p;
      var active = item.id === state.activeId;
      var switching = item.id === state.switchingId;
      var model = modelLabelFor(item);
      var tint = tintOf(item);
      var history = state.historyByPersona[item.id] || null;
      var historyTime = history && history.updatedAt ? listTime(history.updatedAt) : '';
      var rowDesc = active
        ? (history ? '当前会话 · 点击查看历史' : '正在对话 · 点击继续')
      : (history ? '有历史记录 · 点击进入' : 'AI 人格 · 点击进入对话');
      var avatarUrl = personaAvatarUrl(item);
      var avatarInner = avatarUrl
        ? '<img class="ow-avatar-img" src="' + esc(avatarUrl) + '" alt="">'
        : '<span class="ow-avatar-char ow-avatar-whale">' + WHALE_MARK + '</span>';
      html += '' +
        '<div class="ow-persona-row ow-persona-card' + (active ? ' is-active' : '') + (switching ? ' is-switching' : '') + '" role="button" tabindex="0" data-ow-persona="' + esc(item.id) + '" aria-label="' + esc(active ? '继续和' + item.name + '对话' : '切换到人格' + item.name) + '">' +
          '<span class="ow-card-avatar">' +
            '<span class="ow-avatar ow-tint-' + tint + (avatarUrl ? ' has-image' : ' ow-avatar-whale') + '">' +
              avatarInner +
              (active ? '<i class="ow-online-dot"></i>' : '') +
            '</span>' +
            '<span class="ow-persona-avatar-edit" data-ow-persona-avatar="' + esc(item.id) + '" role="button" tabindex="0" aria-label="更换' + esc(item.name) + '的头像" title="更换头像">' + ico('camera') + '</span>' +
          '</span>' +
          '<span class="ow-row-main">' +
            '<span class="ow-row-title"><span class="ow-row-name">' + esc(item.name) + '</span>' + (active ? '<span class="ow-current-tag">当前</span>' : '') + '</span>' +
            '<span class="ow-row-sub">' + (model ? '<span class="ow-model-tag">' + esc(model) + '</span>' : '') + '<span class="ow-row-desc">' + rowDesc + '</span></span>' +
          '</span>' +
          '<span class="ow-row-side">' +
            '<span class="ow-row-time">' + (active ? '现在' : (historyTime || 'AI')) + '</span>' +
            '<span class="ow-row-arrow">' + (switching ? '<span class="ow-row-spin"></span>' : ico('chevron')) + '</span>' +
          '</span>' +
        '</div>';
    }
    r.list.innerHTML = html;
    r.list.scrollTop = 0;
  }

  function loadPersonas(showSkeleton) {
    if (state.loading) return;
    state.loading = true;
    beginRefreshSpin();
    if (!state.loaded || showSkeleton) renderList();

    fetchJson('/api/model-config').then(function (cfg) {
      return Promise.all([
        fetchJson('/api/status').then(function (status) { return status || null; }, function () { return null; }),
        fetchAllSessions().then(function (items) { return items; }, function () { return null; }),
        fetchCurrentSessionId()
      ]).then(function (extra) {
        return {
          cfg: cfg || {},
          status: extra[0] || null,
          sessions: extra[1],
          currentSessionId: extra[2] || ''
        };
      });
    }).then(function (result) {
      var cfg = result.cfg || {};
      var status = result.status;
      state.config = cfg;
      state.status = status;
      if (status && Array.isArray(status.plugins)) applyMinimalPluginList(status.plugins);
      updateAccountBanner();
      var raw = Array.isArray(cfg.personas) ? cfg.personas : [];
      var personas = [];
      for (var i = 0; i < raw.length; i++) {
        var p = raw[i];
        if (!p || !p.id) continue;
        personas.push({
          id: String(p.id),
          name: String(p.name || p.id),
          model: p.model || null
        });
      }
      state.personas = personas;
      var active = status && status.persona ? String(status.persona) : '';
      if (!active && cfg.activePersona) active = String(cfg.activePersona);
      if (!findPersona(active) && personas.length) active = personas[0].id;
      state.activeId = active;
      var found = findPersona(active);
      state.activeName = (status && status.personaName) || (found && found.name) || state.activeName || '鲸鲸';
      state.catalogOk = Array.isArray(result.sessions);
      state.sessions = state.catalogOk ? result.sessions : [];
      state.currentSessionId = result.currentSessionId || '';
      state.historyByPersona = state.catalogOk ? buildHistoryMap(state.sessions, raw) : {};
      if (state.catalogOk) {
        var sessionById = {};
        for (var si = 0; si < state.sessions.length; si++) sessionById[String(state.sessions[si].id)] = state.sessions[si];
        for (var hintPid in state.personaHints) {
          if (!Object.prototype.hasOwnProperty.call(state.personaHints, hintPid)) continue;
          var hintSid = String(state.personaHints[hintPid] || '');
          if (!hintSid || state.historyByPersona[hintPid]) continue;
          var hintItem = sessionById[hintSid];
          if (hintItem) {
            state.historyByPersona[hintPid] = {
              id: hintSid,
              name: hintItem.name ? String(hintItem.name) : '',
              updatedAt: hintItem.updated_at || '',
              ts: Date.parse(hintItem.updated_at || '') || 0,
              hint: true
            };
          }
        }
      }
      state.currentSessionPersonaId = '';
      if (state.catalogOk) {
        for (var s = 0; s < state.sessions.length; s++) {
          if (String(state.sessions[s].id) === state.currentSessionId) {
            state.currentSessionPersonaId = catalogPersonaId(state.sessions[s], raw);
            break;
          }
        }
        if (!state.currentSessionPersonaId && state.currentSessionId) {
          for (var hpid in state.personaHints) {
            if (Object.prototype.hasOwnProperty.call(state.personaHints, hpid) && String(state.personaHints[hpid]) === state.currentSessionId) {
              state.currentSessionPersonaId = hpid;
              break;
            }
          }
        }
      }
      state.loaded = true;
      state.loadError = '';
      state.lastLoad = Date.now();
      setNote('');
      updateSync(true);
      renderList();
      syncChatHeader();
      applyComposerChipsUI();
    }).catch(function (error) {
      state.loadError = (error && error.message) ? String(error.message) : '读取人格列表失败';
      updateSync(false);
      renderList();
      if (state.loaded) setNote('刷新没有成功：' + state.loadError, 'error');
    }).then(function () {
      state.loading = false;
      endRefreshSpin();
      updateAccountBanner();
      if (!state.loaded) renderList();
      if (state.refs.searchInput) {
        state.refs.searchClear.hidden = !trim(state.refs.searchInput.value);
      }
      if (state.reloadPersonasAfterLoad) {
        state.reloadPersonasAfterLoad = false;
        loadPersonas(true);
      }
    });
  }

  function applyScreenClasses() {
    if (!doc.body) return;
    doc.body.classList.toggle('ow-screen-picker', state.screen === 'picker');
    doc.body.classList.toggle('ow-screen-chat', state.screen === 'chat');
  }

  function scrollChatToBottom() {
    var box = $('messages');
    if (box) {
      try {
        box.scrollTop = box.scrollHeight;
      } catch (e) {}
    }
  }

  function setScreen(screen) {
    var previous = state.screen;
    state.screen = screen === 'chat' ? 'chat' : 'picker';
    storeSet(SCREEN_KEY, state.screen);
    applyScreenClasses();
    updateAccountBanner();
    if (state.screen === 'chat') {
      closeProfile();
      closeSheet();
      syncChatHeader();
      if (previous !== 'chat') {
        setTimeout(scrollChatToBottom, 80);
        setTimeout(scrollChatToBottom, 360);
      }
    }
    if (state.booted) {
      markPageReady();
      refreshMinimalPluginOnReturn();
    }
  }

  function enterChat() {
    if (state.switchingId) return;
    setScreen('chat');
  }

  function clearSearch() {
    state.search = '';
    if (state.refs.searchInput) state.refs.searchInput.value = '';
    if (state.refs.searchClear) state.refs.searchClear.hidden = true;
    renderList();
  }

  function openPicker() {
    closeProfile();
    setScreen('picker');
    clearSearch();
    renderList();
    if (!state.ds.missing && state.dsBootChecked) refreshAccountStatus({ silent: true });
    if (!state.loading) {
      loadPersonas(false);
    }
  }

  function showSwitchVeil(target, subText) {
    var r = state.refs;
    if (!r.veil) return;
    paintPersonaAvatarElement(r.veilAvatar, target, initialOf(target.name));
    setAvatarTint(r.veilAvatar, tintOf(target));
    r.veilName.textContent = '正在切换到 ' + target.name;
    if (r.veilSub) r.veilSub.textContent = subText || '正在加载人格与历史会话…';
    state.switchVeilShownAt = Date.now();
    r.veil.setAttribute('aria-busy', 'true');
    r.veil.classList.remove('is-running');
    r.veil.hidden = false;
    // 重新触发 1 秒过渡动画（连续切换时也从头播放）。
    try { void r.veil.offsetWidth; } catch (e0) {}
    r.veil.classList.add('is-running');
  }

  function hideSwitchVeil() {
    if (state.refs.veil) {
      state.refs.veil.classList.remove('is-running');
      state.refs.veil.setAttribute('aria-busy', 'false');
      state.refs.veil.hidden = true;
    }
    state.switchVeilShownAt = 0;
  }

  function reloadPage(delay) {
    setTimeout(function () {
      // Raise the native loading cover before the WebView starts navigating so
      // the raw WhaleLife page is never visible between here and qq.js boot.
      callNative('showLoadingCover', []);
      try {
        window.location.reload();
      } catch (e) {
        window.location.href = window.location.pathname + '#chat';
      }
    }, delay || 240);
  }

  // 人格切换遮罩至少完整播放 1 秒，再切到原生 loading cover 并刷新。
  function reloadAfterSwitchVeil(delay) {
    var elapsed = state.switchVeilShownAt ? Date.now() - state.switchVeilShownAt : SWITCH_VEIL_MIN_MS;
    var wait = Math.max(delay || 0, SWITCH_VEIL_MIN_MS - elapsed);
    reloadPage(wait);
  }

  function planSessionForPersona(personaId, personasRaw, items, currentId) {
    if (!Array.isArray(items)) {
      // Older server without a readable catalog: keep the console's session
      // behavior (switch persona in place) rather than blocking the switch.
      return Promise.resolve({ id: currentId || '', switchSession: false, hasHistory: false, created: false });
    }
    var mapped = pickSessionForPersona(personaId, items, personasRaw);
    if (mapped) {
      return Promise.resolve({
        id: mapped.id,
        switchSession: mapped.id !== currentId,
        hasHistory: true,
        created: false
      });
    }
    var hint = state.personaHints[personaId] ? String(state.personaHints[personaId]) : '';
    if (hint) {
      if (hint === currentId) {
        return Promise.resolve({ id: hint, switchSession: false, hasHistory: true, created: false, hint: true });
      }
      for (var i = 0; i < items.length; i++) {
        if (String(items[i].id) === hint) {
          return Promise.resolve({ id: hint, switchSession: true, hasHistory: true, created: false, hint: true });
        }
      }
    }
    return findSessionContainingPersona(personaId, personasRaw, items, currentId).then(function (foundId) {
      if (foundId) {
        return { id: foundId, switchSession: foundId !== currentId, hasHistory: true, created: false, scanned: true };
      }
      if (!currentId) {
        return { id: '', switchSession: false, hasHistory: false, created: false };
      }
      return sessionHasMessages(currentId).then(function (hasMessages) {
        if (!hasMessages) {
          return { id: currentId, switchSession: false, hasHistory: false, created: false };
        }
        return fetchJson('/api/session/current', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ create: true })
        }).then(function (created) {
          return {
            id: created && created.id ? String(created.id) : '',
            switchSession: true,
            hasHistory: false,
            created: true
          };
        });
      });
    });
  }

  function switchPersona(id) {
    if (state.switchingId) return;
    var target = findPersona(id);
    if (!target) return;
    if (isChatBusy()) {
      showToast('正在回复中，请稍候再切换人格', true);
      return;
    }
    state.switchingId = id;
    setNote('');
    renderList();
    var cfgRef = null;
    var previousPersonaId = state.activeId;
    var currentId = state.currentSessionId || '';
    var targetSessionId = '';
    var planRef = null;

    fetchJson('/api/model-config').then(function (cfg) {
      cfgRef = cfg || {};
      var personas = Array.isArray(cfgRef.personas) ? cfgRef.personas : [];
      var exists = false;
      for (var i = 0; i < personas.length; i++) {
        if (personas[i] && String(personas[i].id) === id) exists = true;
      }
      if (!exists) throw new Error('该人格已不在配置中');
      previousPersonaId = cfgRef.activePersona || (state.status && state.status.persona) || previousPersonaId || id;
      return Promise.all([
        fetchAllSessions().then(function (items) { return items; }, function () { return null; }),
        fetchCurrentSessionId()
      ]);
    }).then(function (extra) {
      currentId = extra[1] || currentId;
      var personas = Array.isArray(cfgRef.personas) ? cfgRef.personas : [];
      return planSessionForPersona(id, personas, extra[0], currentId);
    }).then(function (plan) {
      planRef = plan;
      targetSessionId = plan.id || '';
      showSwitchVeil(target, plan.hasHistory ? '正在载入历史聊天记录…' : '正在准备新的对话…');
      // 1) Persist the active persona through the console's own config API.
      return saveActivePersona(cfgRef, id);
    }).then(function () {
      // 2) Activate the session that belongs to this persona so the chat screen
      // opens with its real history instead of an unrelated/empty session.
      if (planRef && planRef.switchSession && targetSessionId && targetSessionId !== currentId) {
        return useSessionOnServer(targetSessionId).catch(function (error) {
          if (!previousPersonaId) throw error;
          // Roll back the persona if the session could not be activated.
          return fetchJson('/api/model-config').then(function (fresh) {
            return saveActivePersona(fresh, previousPersonaId);
          }, function () {}).then(function () { throw error; }, function () { throw error; });
        });
      }
    }).then(function () {
      state.activeId = id;
      state.activeName = target.name;
      state.currentSessionId = targetSessionId || state.currentSessionId;
      savePersonaHint(id, state.currentSessionId);
      applyComposerChipsUI();
      state.switchingId = '';
      storeSet(SCREEN_KEY, 'chat');
      storeSet(SWITCH_KEY, id);
      // Reload lets the console load the chosen persona + session via its own
      // WebSocket/state initialization — no private hooks into app.js.
      reloadAfterSwitchVeil(260);
    }).catch(function (error) {
      state.switchingId = '';
      hideSwitchVeil();
      endRefreshSpin();
      renderList();
      setNote('切换失败：' + ((error && error.message) || '请稍后重试'), 'error');
      showToast('没有切换成功，请再试一次', true);
    });
  }

  function activatePersonaSession(target, sessionId, createNew) {
    if (state.switchingId || !target) return;
    if (isChatBusy()) {
      showToast('正在回复中，请稍候再切换', true);
      return;
    }
    state.switchingId = target.id;
    setNote('');
    renderList();
    showSwitchVeil(target, createNew ? '正在准备新的对话…' : '正在载入历史聊天记录…');
    var action;
    if (createNew) {
      action = fetchJson('/api/session/current', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ create: true })
      }).then(function (created) {
        return created && created.id ? String(created.id) : '';
      });
    } else {
      action = useSessionOnServer(sessionId).then(function () { return sessionId; });
    }
    action.then(function (activeSessionId) {
      state.currentSessionId = activeSessionId || state.currentSessionId;
      savePersonaHint(target.id, state.currentSessionId);
      applyComposerChipsUI();
      state.switchingId = '';
      storeSet(SCREEN_KEY, 'chat');
      storeSet(SWITCH_KEY, target.id);
      reloadAfterSwitchVeil(220);
    }).catch(function (error) {
      state.switchingId = '';
      hideSwitchVeil();
      renderList();
      setNote('打开历史会话失败：' + ((error && error.message) || '请稍后重试'), 'error');
      showToast('历史会话没有打开，请再试一次', true);
    });
  }

  function onRowClick(id) {
    if (state.switchingId) return;
    if (id !== state.activeId) {
      switchPersona(id);
      return;
    }
    var target = findPersona(id);
    if (!target) {
      enterChat();
      return;
    }
    var history = state.historyByPersona[id] || null;
    if (history && history.id && history.id !== state.currentSessionId) {
      activatePersonaSession(target, history.id, false);
      return;
    }
    if (state.catalogOk && !history && state.currentSessionIdPersonaId && state.currentSessionIdPersonaId !== id) {
      switchPersona(id);
      return;
    }
    enterChat();
  }

  var PAGE_TITLES = {
    overview: '概览',
    models: '模型服务',
    bindings: '使用配置',
    personas: '人格配置',
    chat: '对话',
    memory: '记忆管理',
    plugins: '插件管理',
    logs: '运行日志'
  };

  function pageFromLocation() {
    var hash = String(location.hash || '').replace(/^#/, '');
    return hash.split('/')[0] || 'overview';
  }

  function openMenu() {
    closeAccountPanel();
    closePluginsPanel();
    closeThemePanel();
    closeProfile();
    closeSheet();
    pressCancel();
    ensureSidebarVersion();
    if (!doc.body) return;
    doc.body.classList.add('sidebar-open');
    var scrim = $('sidebar-scrim');
    if (scrim) scrim.hidden = false;
    state.menuOpen = true;
  }

  function closeMenu() {
    if (!doc.body) return;
    doc.body.classList.remove('sidebar-open');
    var scrim = $('sidebar-scrim');
    if (scrim) scrim.hidden = true;
    state.menuOpen = false;
  }

  function enterConsoleMode() {
    if (!doc.body) return;
    closeProfile();
    closeThemePanel();
    closeSheet();
    pressCancel();
    closeMenu();
    if (doc.documentElement) doc.documentElement.classList.remove('qq-mode');
    doc.body.classList.remove('qq-mode', 'ow-ready', 'ow-screen-picker', 'ow-screen-chat');
    doc.body.classList.add('ow-console-mode');
    state.consoleMode = true;
    var page = pageFromLocation();
    try {
      doc.title = APP_NAME + ' · ' + (PAGE_TITLES[page] || '控制台');
    } catch (e) {}
    markPageReady();
  }

  /* ------------------------------------------------------------------------
   * Composer chips: 深度思考 / 智能搜索（per-conversation switches）
   * ---------------------------------------------------------------------- */

  function composerSessionId() {
    var id = state.currentSessionId ? String(state.currentSessionId) : '';
    return id || COMPOSER_DEFAULT_SESSION;
  }

  function deepThinkingKey() {
    return DEEP_THINKING_KEY_PREFIX + composerSessionId();
  }

  function webSearchKey() {
    return WEB_SEARCH_KEY_PREFIX + composerSessionId();
  }

  function deepThinkingStoredOn() {
    // Default off (reasoning low). Only an explicit "on" enables it.
    return prefGet(deepThinkingKey(), 'off') === 'on';
  }

  function webSearchStoredOn() {
    // Default on; only an explicit "off" disables the current conversation.
    return prefGet(webSearchKey(), 'on') !== 'off';
  }

  function setRootAttr(name, value) {
    var root = doc.documentElement;
    if (!root) return;
    if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }

  function personaByIdInConfig(cfg, id) {
    if (!cfg || !Array.isArray(cfg.personas)) return null;
    for (var i = 0; i < cfg.personas.length; i++) {
      var persona = cfg.personas[i];
      if (persona && String(persona.id) === String(id)) return persona;
    }
    return null;
  }

  /**
   * Only the built-in DeepSeek account provider ("deepseek-account") with an
   * enabled V4.1F chat model supports deep thinking. A user-supplied DeepSeek
   * API / relay provider is deliberately rejected, even with the same model id.
   */
  function isDeepSeekAccountV41FlashConfig(cfg, personaId) {
    if (!cfg || typeof cfg !== 'object') return false;
    var pid = String(personaId || (cfg.activePersona || ''));
    var persona = personaByIdInConfig(cfg, pid);
    if (!persona && cfg.activePersona) persona = personaByIdInConfig(cfg, cfg.activePersona);
    var selected = persona && persona.model ? String(persona.model) : '';
    if (!selected && cfg.bindings && cfg.bindings.chat) selected = String(cfg.bindings.chat);
    if (!selected) return false;
    var models = Array.isArray(cfg.models) ? cfg.models : [];
    var model = null;
    for (var i = 0; i < models.length; i++) {
      if (models[i] && String(models[i].id) === selected) {
        model = models[i];
        break;
      }
    }
    if (!model || model.enabled === false || String(model.type || '') !== 'chat') return false;
    var providers = Array.isArray(cfg.providers) ? cfg.providers : [];
    var provider = null;
    for (var j = 0; j < providers.length; j++) {
      if (providers[j] && String(providers[j].id) === String(model.provider)) {
        provider = providers[j];
        break;
      }
    }
    if (!provider || provider.enabled === false) return false;
    if (String(provider.id || '') !== 'deepseek-account') return false;
    if (String(provider.protocol || 'openai-compatible') !== 'openai-compatible') return false;
    var wire = String(model.model || '').toLowerCase();
    var cfgId = String(model.id || selected).toLowerCase();
    if (wire === 'deepseek-flash' || wire === 'deepseek-v4.1-flash') return true;
    // Legacy / derived configs: accept only V4.1 Flash characteristics and
    // never a V4 Pro (or other) model.
    var text = wire + ' ' + cfgId;
    return /v4\.?1[^a-z0-9]*flash|flash[^a-z0-9]*v4\.?1/.test(text) && !/v4[^a-z0-9]*pro/.test(text);
  }

  function deepThinkingSupportedNow() {
    return !!(state.deepThinkingPluginActive && isDeepSeekAccountV41FlashConfig(state.config, state.activeId));
  }

  function composerChipsMarkup() {
    return '' +
      '<button type="button" id="ow-deepthinking-toggle" class="ow-chip" role="switch" aria-checked="false" aria-label="深度思考" disabled>' +
        ico('atom') + '<span>深度思考</span>' +
      '</button>' +
      '<button type="button" id="ow-websearch-toggle" class="ow-chip" role="switch" aria-checked="true" aria-label="联网搜索" title="当前对话联网搜索开关">' +
        ico('globe') + '<span>智能搜索</span>' +
      '</button>';
  }

  function ensureComposerChips() {
    var form = $('chat-form');
    if (!form) return null;
    var footer = form.querySelector('.composer-footer');
    if (!footer) return null;
    var existing = doc.getElementById('ow-composer-chips');
    if (!existing) {
      existing = doc.createElement('div');
      existing.id = 'ow-composer-chips';
      existing.className = 'ow-composer-chips';
      existing.innerHTML = composerChipsMarkup();
    }
    if (existing.parentNode !== footer) {
      var attach = footer.querySelector('.attach');
      if (attach && attach.parentNode === footer) footer.insertBefore(existing, attach);
      else footer.appendChild(existing);
    }
    return existing;
  }

  function syncSendButtonLabels() {
    var send = $('send');
    if (!send) return;
    // 底部输入区按设计参考使用「向上箭头」发送图标（只替换该按钮的图形）。
    var sendIcon = send.querySelector ? send.querySelector('svg') : null;
    if (sendIcon && sendIcon.getAttribute('data-ow-send-arrow') !== '1') {
      sendIcon.setAttribute('data-ow-send-arrow', '1');
      sendIcon.innerHTML = '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>';
    }
    var label = trim(send.textContent || '');
    var value = label.indexOf('补充') >= 0 ? '补充' : '发送';
    if (send.getAttribute('aria-label') !== value) send.setAttribute('aria-label', value);
    if (send.getAttribute('title') !== value) send.setAttribute('title', value);
  }

  function applyDeepThinkingUI() {
    var btn = $('ow-deepthinking-toggle');
    var active = !!state.deepThinkingPluginActive;
    var supported = isDeepSeekAccountV41FlashConfig(state.config, state.activeId);
    var usable = active && supported;
    var storedOn = deepThinkingStoredOn();
    var on = usable && storedOn;
    if (btn) {
      var hidden = !active;
      if (btn.hidden !== hidden) btn.hidden = hidden;
      var disabled = !usable;
      if (btn.disabled !== disabled) btn.disabled = disabled;
      btn.classList.toggle('is-disabled', !usable);
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-disabled', usable ? 'false' : 'true');
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.title = !active
        ? '深度思考插件不可用'
        : (supported
          ? (on ? '深度思考：开（点击关闭）' : '深度思考：关（点击开启）')
          : '深度思考仅支持 DeepSeek 账号 V4.1F');
    }
    setRootAttr('data-ow-deepthinking', on ? 'on' : 'off');
  }

  function applyWebSearchUI() {
    var btn = $('ow-websearch-toggle');
    var active = !!state.webSearchPluginActive;
    var storedOn = webSearchStoredOn();
    var hidden = !active;
    if (btn) {
      if (btn.hidden !== hidden) btn.hidden = hidden;
      var disabled = !active;
      if (btn.disabled !== disabled) btn.disabled = disabled;
      btn.classList.toggle('is-disabled', !active);
      btn.classList.toggle('is-on', active && storedOn);
      btn.setAttribute('aria-disabled', active ? 'false' : 'true');
      btn.setAttribute('aria-checked', active ? (storedOn ? 'true' : 'false') : 'true');
      btn.title = active
        ? (storedOn ? '当前对话联网搜索开关：开（点击关闭）' : '当前对话联网搜索开关：关（点击开启）')
        : '当前对话联网搜索开关（未检测到联网搜索插件）';
    }
    // Missing/loading must stay "on": app.js only disables web search on "off".
    setRootAttr('data-ow-websearch', active && !storedOn ? 'off' : 'on');
  }

  function applyComposerChipsUI() {
    ensureComposerChips();
    applyDeepThinkingUI();
    applyWebSearchUI();
    syncSendButtonLabels();
  }

  function toggleDeepThinking() {
    if (!state.deepThinkingPluginActive) return false;
    if (!isDeepSeekAccountV41FlashConfig(state.config, state.activeId)) {
      applyComposerChipsUI();
      return false;
    }
    var next = !deepThinkingStoredOn();
    prefSet(deepThinkingKey(), next ? 'on' : 'off');
    applyComposerChipsUI();
    showToast(next ? '深度思考已开启' : '深度思考已关闭', false);
    return true;
  }

  function toggleWebSearch() {
    if (!state.webSearchPluginActive) return false;
    var next = !webSearchStoredOn();
    prefSet(webSearchKey(), next ? 'on' : 'off');
    applyComposerChipsUI();
    showToast(next ? '智能搜索已开启' : '智能搜索已关闭', false);
    return true;
  }

  function refreshComposerModelConfig(force) {
    var now = Date.now();
    if (!force && now - (state.lastComposerModelRefreshAt || 0) < 800) {
      applyComposerChipsUI();
      return Promise.resolve(state.config);
    }
    state.lastComposerModelRefreshAt = now;
    if (state.composerModelFetching) return state.composerModelFetching;
    var request = fetchJson('/api/model-config').then(function (cfg) {
      state.composerModelFetching = null;
      if (cfg && typeof cfg === 'object') state.config = cfg;
      applyComposerChipsUI();
      return state.config;
    }, function () {
      state.composerModelFetching = null;
      applyComposerChipsUI();
      return state.config;
    });
    state.composerModelFetching = request;
    return request;
  }

  function refreshComposerSession() {
    if (state.switchingId) return Promise.resolve(state.currentSessionId);
    return fetchCurrentSessionId().then(function (id) {
      var next = id ? String(id) : '';
      if (next && next !== String(state.currentSessionId || '')) {
        state.currentSessionId = next;
      }
      applyComposerChipsUI();
      return state.currentSessionId;
    }, function () {
      applyComposerChipsUI();
      return state.currentSessionId;
    });
  }

  function installComposerApis() {
    window.OhWhaleDeepThinking = {
      active: function () { return !!state.deepThinkingPluginActive; },
      supported: function () { return deepThinkingSupportedNow(); },
      isOn: function () { return deepThinkingSupportedNow() && deepThinkingStoredOn(); },
      setOn: function (on) {
        if (!state.deepThinkingPluginActive) return false;
        prefSet(deepThinkingKey(), on ? 'on' : 'off');
        applyComposerChipsUI();
        return !!deepThinkingSupportedNow() && deepThinkingStoredOn() === !!on;
      }
    };
    window.OhWhaleWebSearch = {
      active: function () { return !!state.webSearchPluginActive; },
      supported: function () { return !!state.webSearchPluginActive; },
      isOn: function () { return !state.webSearchPluginActive || webSearchStoredOn(); },
      setOn: function (on) {
        if (!state.webSearchPluginActive) return false;
        prefSet(webSearchKey(), on ? 'on' : 'off');
        applyComposerChipsUI();
        return webSearchStoredOn() === !!on;
      }
    };
  }

  function applyMinimalPluginList(plugins) {
    var found = null;
    var deep = null;
    var web = null;
    if (Array.isArray(plugins)) {
      for (var i = 0; i < plugins.length; i++) {
        var item = plugins[i];
        if (!item) continue;
        var id = String(item.id || '');
        if (id === MINIMAL_PLUGIN_ID) found = item;
        else if (id === DEEP_THINKING_PLUGIN_ID) deep = item;
        else if (WEB_SEARCH_PLUGIN_IDS[id]) web = item;
      }
    }
    state.minimalPluginPresent = !!found;
    state.minimalPluginStatus = found ? String(found.status || '') : '';
    state.minimalActive = !!(found && String(found.status || '') === 'active');
    state.deepThinkingPluginPresent = !!deep;
    state.deepThinkingPluginActive = !!(deep && String(deep.status || '') === 'active');
    state.webSearchPluginPresent = !!web;
    state.webSearchPluginActive = !!(web && String(web.status || '') === 'active');
    applyMinimalUI();
    applyComposerChipsUI();
  }

  function refreshMinimalPluginState() {
    if (state.minimalFetching) return state.minimalFetching;
    state.lastMinimalRefreshAt = Date.now();
    var request = fetchJson('/api/status').then(function (status) {
      state.minimalFetching = null;
      if (status && status.persona) state.activeId = String(status.persona);
      applyMinimalPluginList(status && Array.isArray(status.plugins) ? status.plugins : []);
      applyComposerChipsUI();
      return status;
    }, function () {
      state.minimalFetching = null;
      applyComposerChipsUI();
      return null;
    });
    state.minimalFetching = request;
    return request;
  }

  function refreshMinimalPluginOnReturn() {
    if (!state.booted) return;
    var now = Date.now();
    if (now - (state.lastMinimalRefreshAt || 0) < 1200) {
      applyComposerChipsUI();
      return;
    }
    refreshMinimalPluginState();
    refreshComposerModelConfig();
    refreshComposerSession();
  }

  function applyMinimalUI() {
    var btn = state.refs.minimalToggle;
    if (!btn) return;
    var present = !!state.minimalPluginPresent;
    btn.hidden = !present;
    btn.disabled = state.minimalBusy || state.minimalPluginStatus === 'loading';
    btn.classList.toggle('is-on', present && state.minimalActive);
    btn.setAttribute('aria-checked', present && state.minimalActive ? 'true' : 'false');
    btn.title = present
      ? (state.minimalActive ? '极简对话插件：已启用（点击停用）' : '极简对话插件：已停用（点击启用）')
      : '极简对话插件不可用';
  }

  function setMinimalPlugin(on, silent) {
    if (state.minimalBusy) return Promise.resolve(false);
    if (!state.minimalPluginPresent) {
      if (!silent) showToast('极简对话插件不可用', true);
      return Promise.resolve(false);
    }
    state.minimalBusy = true;
    applyMinimalUI();
    return fetchJson('/api/plugin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: MINIMAL_PLUGIN_ID, action: on ? 'start' : 'stop' })
    }).then(function () {
      state.minimalBusy = false;
      state.minimalActive = !!on;
      applyMinimalUI();
      if (!silent) notifyToast(on ? '极简对话已开启 · 之后的回复更简洁' : '极简对话已关闭', false);
      return refreshMinimalPluginState();
    }, function (error) {
      state.minimalBusy = false;
      applyMinimalUI();
      notifyToast('极简对话插件操作失败：' + ((error && error.message) || '请稍后重试'), true);
      refreshMinimalPluginState();
      return false;
    });
  }

  function handleMenuToggleClick() {
    if (doc.body && doc.body.classList.contains('sidebar-open')) closeMenu();
    else openMenu();
  }

  function ensureMenuBinding() {
    var toggle = $('menu-toggle');
    if (!toggle) return;
    if (toggle.onclick !== handleMenuToggleClick) toggle.onclick = handleMenuToggleClick;
  }

  function ensureSidebarVersion() {
    var bottom = doc.querySelector('#sidebar .sidebar-bottom');
    var host = bottom || doc.querySelector('#sidebar');
    if (!host) return;
    var version = doc.getElementById('ow-sidebar-version');
    if (version && version.parentNode === host) {
      var expected = 'v' + VERSION;
      if (version.textContent !== expected) version.textContent = expected;
      return;
    }
    if (version && version.parentNode) version.parentNode.removeChild(version);
    version = doc.createElement('span');
    version.id = 'ow-sidebar-version';
    version.className = 'ow-sidebar-version' + (bottom ? '' : ' is-fallback');
    version.textContent = 'v' + VERSION;
    version.title = APP_NAME + ' v' + VERSION;
    host.appendChild(version);
  }

  function toggleMinimal() {
    setMinimalPlugin(!state.minimalActive, false);
  }

  function stripMinimalFromBubble(bubble) {
    if (!bubble) return false;
    var text = bubble.textContent || '';
    var start = text.indexOf(MIN_OPEN);
    if (start < 0) return false;
    var closeAt = text.indexOf(MIN_CLOSE, start);
    var end = closeAt >= 0 ? closeAt + MIN_CLOSE.length : Math.min(text.length, start + 220);
    while (end < text.length) {
      var ch = text.charAt(end);
      if (ch === '\n' || ch === '\r' || ch === ' ' || ch === '\t') end++;
      else break;
    }
    var walker = doc.createTreeWalker(bubble, 4, null, false);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var pos = 0;
    var changed = false;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var value = node.nodeValue || '';
      var len = value.length;
      var a = Math.max(0, start - pos);
      var b = Math.min(len, end - pos);
      if (b > a) {
        node.nodeValue = value.slice(0, a) + value.slice(b);
        changed = true;
      }
      pos += len;
    }
    if (changed) {
      var blocks = bubble.querySelectorAll('p, div');
      for (var j = blocks.length - 1; j >= 0; j--) {
        var el = blocks[j];
        if (el === bubble) continue;
        if (trim(el.textContent || '') === '' && !el.querySelector('img, video, audio, iframe, table, pre, hr, br, input, button')) {
          if (el.parentNode) el.parentNode.removeChild(el);
        }
      }
      var first = bubble.firstChild;
      if (first && first.nodeType === 3) {
        first.nodeValue = first.nodeValue.replace(/^[\s\r\n]+/, '');
      }
    }
    return changed;
  }

  function stripMinimalDirectives(root) {
    if (!root) return;
    var bubbles = root.querySelectorAll('.message.user .bubble');
    for (var i = 0; i < bubbles.length; i++) stripMinimalFromBubble(bubbles[i]);
  }

  /* ------------------------------------------------------------------------
   * Segmented expression: split assistant bubbles on [[OW_SEG]]
   * Only the App presentation is split. Stored history / model context keeps
   * the original single message with the marker.
   * ---------------------------------------------------------------------- */

  function splitTextNodeByMarker(node, ctx) {
    var value = node.nodeValue || '';
    if (value.indexOf(OW_SEG_MARKER) < 0) return [[node]];
    ctx.consumed = true;
    var pieces = [];
    var current = [];
    var pattern = /[ \t\r\n]*\[\[OW_SEG\]\][ \t\r\n]*/g;
    var last = 0;
    var match;
    while ((match = pattern.exec(value))) {
      var before = value.slice(last, match.index);
      if (before) current.push(before);
      pieces.push(current);
      current = [];
      last = pattern.lastIndex;
    }
    var tail = value.slice(last);
    if (tail) current.push(tail);
    // Always keep the trailing piece, even when empty: a marker at the end of
    // a text node still separates it from the following sibling nodes.
    pieces.push(current);
    var out = [];
    for (var i = 0; i < pieces.length; i++) {
      var nodes = [];
      for (var j = 0; j < pieces[i].length; j++) {
        if (pieces[i][j]) nodes.push(doc.createTextNode(pieces[i][j]));
      }
      out.push(nodes);
    }
    return out;
  }

  function splitNodeByMarker(node, ctx) {
    if (!node) return [[]];
    if (node.nodeType === 3) return splitTextNodeByMarker(node, ctx);
    if (node.nodeType !== 1) return [[node]];
    var tag = String(node.tagName || '').toUpperCase();
    if (OW_SEG_SKIP_TAGS[tag]) return [[node]];
    if (String(node.textContent || '').indexOf(OW_SEG_MARKER) < 0) return [[node]];
    var consumedBefore = ctx.consumed;
    var pieces = splitChildrenByMarker(node, ctx);
    // The marker may live only inside protected markup (e.g. <pre>). In
    // that case nobody consumed it and the original subtree must stay intact.
    if (ctx.consumed === consumedBefore) return [[node]];
    var out = [];
    for (var i = 0; i < pieces.length; i++) {
      var piece = pieces[i];
      if (!piece.length) {
        out.push([]);
        continue;
      }
      var clone = node.cloneNode(false);
      for (var j = 0; j < piece.length; j++) clone.appendChild(piece[j]);
      out.push([clone]);
    }
    return out;
  }

  function splitChildrenByMarker(container, ctx) {
    var pieces = [[]];
    var children = container.childNodes || [];
    for (var i = 0; i < children.length; i++) {
      var childPieces = splitNodeByMarker(children[i], ctx);
      for (var p = 0; p < childPieces.length; p++) {
        if (p > 0) pieces.push([]);
        var target = pieces[pieces.length - 1];
        var nodes = childPieces[p];
        for (var n = 0; n < nodes.length; n++) target.push(nodes[n]);
      }
    }
    return pieces;
  }

  function isOwSegSkipTag(tag) {
    return !!OW_SEG_SKIP_TAGS[String(tag || '').toUpperCase()];
  }

  // Visible text nodes in document order, skipping protected markup
  // (pre/code/table/script/...). Used for cross-node marker cleanup and for
  // streaming-only marker hiding; never touches stored state or history.
  function collectOwSegTextNodes(root) {
    var nodes = [];
    if (!root) return nodes;
    (function walk(node) {
      var children = node.childNodes || [];
      for (var i = 0; i < children.length; i++) {
        var child = children[i];
        if (child.nodeType === 3) nodes.push(child);
        else if (child.nodeType === 1 && !isOwSegSkipTag(child.tagName)) walk(child);
      }
    })(root);
    return nodes;
  }

  function removeOwSegMarkerRuns(nodes, replacement) {
    if (!nodes || !nodes.length) return false;
    var spans = [];
    var combined = '';
    for (var i = 0; i < nodes.length; i++) {
      var value = nodes[i].nodeValue || '';
      spans.push({ node: nodes[i], start: combined.length, end: combined.length + value.length });
      combined += value;
    }
    if (combined.indexOf(OW_SEG_MARKER) < 0) return false;
    var ranges = [];
    var pattern = /[ \t\r\n]*\[\[OW_SEG\]\][ \t\r\n]*/g;
    var match;
    while ((match = pattern.exec(combined))) {
      if (!match[0].length) {
        pattern.lastIndex++;
        continue;
      }
      ranges.push({ start: match.index, end: pattern.lastIndex });
    }
    if (!ranges.length) return false;
    var changed = false;
    for (var s = 0; s < spans.length; s++) {
      var span = spans[s];
      var original = span.node.nodeValue || '';
      var out = '';
      var cursor = span.start;
      for (var r = 0; r < ranges.length; r++) {
        var range = ranges[r];
        if (range.end <= span.start || range.start >= span.end) continue;
        var cutStart = Math.max(range.start, span.start);
        var cutEnd = Math.min(range.end, span.end);
        if (cutStart > cursor) out += original.slice(cursor - span.start, cutStart - span.start);
        if (replacement && range.start >= span.start && range.start < span.end) out += replacement;
        if (cutEnd > cursor) cursor = cutEnd;
      }
      if (cursor < span.end) out += original.slice(cursor - span.start);
      if (out !== original) {
        span.node.nodeValue = out;
        changed = true;
      }
    }
    return changed;
  }

  function restoreOwSegStreamSeparators(root) {
    if (!root || !root.ownerDocument) return false;
    var walker = root.ownerDocument.createTreeWalker(root, 4, null, false);
    var changed = false;
    while (walker.nextNode()) {
      var node = walker.currentNode;
      var value = node.nodeValue || '';
      if (value.indexOf(OW_SEG_STREAM_SEP) >= 0) {
        node.nodeValue = value.split(OW_SEG_STREAM_SEP).join(OW_SEG_MARKER);
        changed = true;
      }
    }
    return changed;
  }

  function stripTrailingOwSegPrefix(nodes, minLength) {
    if (!nodes || !nodes.length) return false;
    var marker = OW_SEG_MARKER;
    var min = Math.max(1, minLength || 1);
    for (var i = nodes.length - 1; i >= 0; i--) {
      var node = nodes[i];
      var value = node.nodeValue || '';
      if (!value) continue;
      var max = Math.min(value.length, marker.length - 1);
      for (var len = max; len >= min; len--) {
        if (value.slice(-len) === marker.slice(0, len)) {
          node.nodeValue = value.slice(0, value.length - len);
          return true;
        }
      }
      return false;
    }
    return false;
  }

  function cleanOwSegMarkersInContainer(container, options) {
    if (!container) return false;
    var opts = options || {};
    var nodes = collectOwSegTextNodes(container);
    if (!nodes.length) return false;
    var changed = removeOwSegMarkerRuns(nodes);
    if (opts.trailingPartial) {
      if (stripTrailingOwSegPrefix(nodes, opts.minPartialLength || 2)) changed = true;
    }
    return changed;
  }

  function trimOwSegEdgeWhitespace(container) {
    if (!container) return;
    var nodes = collectOwSegTextNodes(container);
    if (!nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (first === last) {
      first.nodeValue = (first.nodeValue || '').replace(/^[ \t\r\n]+/, '').replace(/[ \t\r\n]+$/, '');
      return;
    }
    first.nodeValue = (first.nodeValue || '').replace(/^[ \t\r\n]+/, '');
    last.nodeValue = (last.nodeValue || '').replace(/[ \t\r\n]+$/, '');
  }

  function nodeHasMeaningfulContent(node) {
    if (!node) return false;
    if (node.nodeType === 3) return trim(node.nodeValue || '') !== '';
    if (node.nodeType !== 1) return false;
    var tag = String(node.tagName || '').toUpperCase();
    if (tag === 'IMG' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'IFRAME' ||
        tag === 'SVG' || tag === 'CANVAS' || tag === 'INPUT' || tag === 'BUTTON' || tag === 'HR') {
      return true;
    }
    var children = node.childNodes || [];
    for (var i = 0; i < children.length; i++) {
      if (nodeHasMeaningfulContent(children[i])) return true;
    }
    return false;
  }

  function segmentPieceHasContent(piece) {
    for (var i = 0; i < piece.length; i++) {
      if (nodeHasMeaningfulContent(piece[i])) return true;
    }
    return false;
  }

  function splitAssistantMessage(message) {
    if (!message || !message.parentNode) return false;
    if (message.getAttribute('data-ow-segmented') === '1') return false;
    if (message.classList.contains('user') || message.classList.contains('error')) return false;
    if (message.getAttribute('data-thinking') === '1' || message.getAttribute('data-streaming') === '1') return false;
    var bubble = message.querySelector('.bubble');
    if (!bubble) {
      message.setAttribute('data-ow-segmented', '1');
      return false;
    }
    var answer = bubble.querySelector('.chat-answer');
    var container = answer || bubble;
    restoreOwSegStreamSeparators(container);
    var text = String(container.textContent || '');
    if (text.indexOf(OW_SEG_MARKER) < 0) {
      if (text.indexOf('[[OW') >= 0) {
        if (cleanOwSegMarkersInContainer(container, { trailingPartial: true, minPartialLength: 4 })) {
          trimOwSegEdgeWhitespace(container);
        }
      }
      message.setAttribute('data-ow-segmented', '1');
      return false;
    }
    var ctx = { consumed: false };
    var pieces = splitChildrenByMarker(container, ctx);
    if (!ctx.consumed) {
      // The marker only lives inside protected markup (code/table/list/...)
      // or spans multiple sibling nodes/tags. Remove the visible residue when
      // it spans nodes; protected markup stays untouched.
      if (cleanOwSegMarkersInContainer(container, { trailingPartial: true, minPartialLength: 4 })) {
        trimOwSegEdgeWhitespace(container);
      }
      message.setAttribute('data-ow-segmented', '1');
      return false;
    }
    var segments = [];
    for (var i = 0; i < pieces.length; i++) {
      if (!segmentPieceHasContent(pieces[i])) continue;
      var holder = doc.createElement('div');
      for (var h = 0; h < pieces[i].length; h++) holder.appendChild(pieces[i][h]);
      cleanOwSegMarkersInContainer(holder, { trailingPartial: true, minPartialLength: 4 });
      trimOwSegEdgeWhitespace(holder);
      var nodes = [];
      while (holder.firstChild) nodes.push(holder.removeChild(holder.firstChild));
      if (!segmentPieceHasContent(nodes)) continue;
      segments.push(nodes);
    }
    var parent = message.parentNode;
    if (!segments.length) {
      // The bubble only contained marker/whitespace: never leave an empty
      // first/last bubble behind.
      parent.removeChild(message);
      return true;
    }
    var count = segments.length;
    for (var s = 0; s < count; s++) {
      var clone = message.cloneNode(true);
      // Keep one stable identity per segment so Orca does not treat the
      // splits as brand-new messages and replay entrance animations.
      var baseKey = message.getAttribute('data-detail-key') || message.getAttribute('data-mid') || '';
      if (baseKey) {
        clone.setAttribute('data-detail-key', baseKey + '#seg:' + s);
      }
      clone.classList.add('ow-orca-cascade', 'ow-orca-cascade-settled');
      clone.__owOrcaCascadeOwned = true;
      var cloneBubble = clone.querySelector('.bubble');
      var cloneAnswer = answer ? cloneBubble.querySelector('.chat-answer') : null;
      var target = cloneAnswer || cloneBubble;
      while (target.firstChild) target.removeChild(target.firstChild);
      var segment = segments[s];
      for (var n = 0; n < segment.length; n++) target.appendChild(segment[n]);
      clone.classList.add('ow-segment');
      clone.setAttribute('data-ow-segmented', '1');
      clone.setAttribute('data-ow-segment-index', String(s));
      clone.setAttribute('data-ow-segment-count', String(count));
      parent.insertBefore(clone, message);
    }
    parent.removeChild(message);
    return true;
  }

  function segmentAssistantMessages(root) {
    if (!root) return;
    var messages = root.querySelectorAll('.message:not([data-ow-segmented])');
    for (var i = 0; i < messages.length; i++) {
      var message = messages[i];
      if (!message || !message.parentNode) continue;
      splitAssistantMessage(message);
    }
  }

  // A segmented message can still carry a marker if a skin/clone copied the
  // attribute, or if the marker spanned protected markup. Clean visible
  // residue without re-splitting (keeps segment indexes stable).
  function cleanSegmentedAssistantResidue(root) {
    if (!root) return;
    var messages = root.querySelectorAll('.message[data-ow-segmented="1"]');
    for (var i = 0; i < messages.length; i++) {
      var message = messages[i];
      if (!message || !message.parentNode) continue;
      if (message.classList.contains('user') || message.classList.contains('error')) continue;
      if (message.getAttribute('data-thinking') === '1' || message.getAttribute('data-streaming') === '1') continue;
      var bubble = message.querySelector('.bubble');
      if (!bubble) continue;
      var container = bubble.querySelector('.chat-answer') || bubble;
      if (String(container.textContent || '').indexOf('[[OW') < 0) continue;
      if (cleanOwSegMarkersInContainer(container, { trailingPartial: true, minPartialLength: 4 })) {
        trimOwSegEdgeWhitespace(container);
      }
    }
  }

  // Streaming replies are redrawn by core on every chunk, so never clone or
  // split their nodes here. Only hide the protocol marker (and a trailing
  // incomplete prefix) in the visible text; the final split happens once
  // data-streaming is gone.
  function cleanStreamingSegmentMarkers(root) {
    if (!root) return;
    var messages = root.querySelectorAll('.message[data-streaming="1"]:not(.user):not(.error)');
    for (var i = 0; i < messages.length; i++) {
      var message = messages[i];
      if (message.getAttribute('data-thinking') === '1') continue;
      var bubble = message.querySelector('.bubble');
      if (!bubble) continue;
      var container = bubble.querySelector('.chat-answer') || bubble;
      var nodes = collectOwSegTextNodes(container);
      if (!nodes.length) continue;
      removeOwSegMarkerRuns(nodes, OW_SEG_STREAM_SEP);
      stripTrailingOwSegPrefix(nodes, 2);
    }
  }

  function scheduleStripMinimal() {
    // MutationObserver 回调是微任务，在浏览器绘制前同步处理可避免旧气泡里
    // 的提示词上下文闪一下。处理产生的二次变更会在下一轮回调中被忽略。
    if (state.stripQueued) return;
    state.stripQueued = true;
    try {
      var box = $('messages');
      stripMinimalDirectives(box);
      cleanStreamingSegmentMarkers(box);
      segmentAssistantMessages(box);
      syncMessageAvatars(box);
      syncTtsBubbles(box);
    } catch (e) {
    } finally {
      state.stripQueued = false;
    }
  }

  function ensureMessageObserver() {
    var box = $('messages');
    if (!box || typeof window.MutationObserver !== 'function') return;
    if (state.messageObserver && state.observedBox === box) return;
    if (state.messageObserver) {
      try { state.messageObserver.disconnect(); } catch (e) {}
    }
    state.observedBox = box;
    state.messageObserver = new MutationObserver(function () {
      scheduleStripMinimal();
    });
    state.messageObserver.observe(box, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-streaming']
    });
  }

  // Core's whole-page render replaces #content (including #messages and
  // #chat-form). Rehydrate the skin before the next paint instead of waiting
  // for the 420ms tryBoot poll. Only the chat route is handled so console
  // pages keep their own observers/logic untouched.
  function ensureChatDomObserver() {
    if (state.chatDomObserver || typeof window.MutationObserver !== 'function') return;
    if (!doc.body) return;
    state.chatDomObserver = new MutationObserver(function () {
      handleChatDomMutations();
    });
    state.chatDomObserver.observe(doc.body, { childList: true, subtree: true });
  }

  function chatDomNeedsSync() {
    var box = $('messages');
    var form = $('chat-form');
    if (!box || !form) return false;
    if (state.observedBox !== box || state.observedForm !== form) return true;
    var send = $('send');
    if (send && send.querySelector && send.querySelector('svg:not([data-ow-send-arrow="1"])')) return true;
    var footer = form.querySelector('.composer-footer');
    if (!footer) return true;
    var chips = doc.getElementById('ow-composer-chips');
    if (!chips || chips.parentNode !== footer) return true;
    return false;
  }

  function handleChatDomMutations() {
    if (state.rehydratingChat || state.rehydrateQueued) return;
    if (location.hash !== '#chat' || !state.booted) return;
    if (!$('shell') || $('shell').hidden) return;
    if (!chatDomNeedsSync()) return;
    state.rehydrateQueued = true;
    Promise.resolve().then(function () {
      state.rehydrateQueued = false;
      syncChangedChatDom();
    });
  }

  function syncChangedChatDom() {
    if (state.rehydratingChat) return;
    if (location.hash !== '#chat' || !state.booted) return;
    if (!$('shell') || $('shell').hidden) return;
    var box = $('messages');
    var form = $('chat-form');
    if (!box || !form) return;
    if (state.observedBox !== box || state.observedForm !== form) {
      rehydrateChatDom();
      return;
    }
    if (!chatDomNeedsSync()) return;
    state.rehydratingChat = true;
    try {
      applyComposerChipsUI();
    } catch (e) {
    } finally {
      state.rehydratingChat = false;
    }
  }

  function rehydrateChatDom() {
    if (state.rehydratingChat) return;
    if (location.hash !== '#chat' || !state.booted) return;
    if (!$('shell') || $('shell').hidden) return;
    var box = $('messages');
    var form = $('chat-form');
    if (!box || !form) return;
    state.rehydratingChat = true;
    try {
      // Keep reading position: stay pinned to the bottom when already there,
      // otherwise keep the same scrollTop while message bubbles get split.
      var prevTop = box.scrollTop;
      var nearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 80;
      ensureMessageObserver();
      stripMinimalDirectives(box);
      cleanStreamingSegmentMarkers(box);
      segmentAssistantMessages(box);
      cleanSegmentedAssistantResidue(box);
      syncMessageAvatars(box);
      syncTtsBubbles(box);
      syncGlobalAvatars();
      applyComposerChipsUI();
      try {
        box.scrollTop = nearBottom ? box.scrollHeight : prevTop;
      } catch (e) {}
      state.observedBox = box;
      state.observedForm = form;
    } catch (e) {
    } finally {
      state.rehydratingChat = false;
    }
  }

  function bindRootEvents() {
    var r = state.refs;
    if (!r.list || r.list.getAttribute('data-ow-bound') === '1') return;

    if (r.refresh) {
      r.refresh.addEventListener('click', function () {
        if (state.loading) {
          beginRefreshSpin();
          return;
        }
        loadPersonas(true);
      });
    }
    if (r.brandMenu) r.brandMenu.addEventListener('click', function () { openMenu(); });
    if (r.myBtn) r.myBtn.addEventListener('click', openProfile);
    if (r.chatMe) r.chatMe.addEventListener('click', openProfile);
    if (r.dsBannerLogin) r.dsBannerLogin.addEventListener('click', function () { dsAccountLogin(); });
    if (r.dsBannerModels) r.dsBannerModels.addEventListener('click', function () { location.hash = '#models'; });
    if (r.menuBtn) r.menuBtn.addEventListener('click', function () { openMenu(); });
    if (r.minimalToggle) r.minimalToggle.addEventListener('click', function () { toggleMinimal(); });
    if (r.openList) r.openList.addEventListener('click', function () { openPicker(); });

    if (r.searchInput) {
      r.searchInput.addEventListener('input', function () {
        state.search = r.searchInput.value || '';
        if (r.searchClear) r.searchClear.hidden = !trim(state.search);
        renderList();
      });
    }
    if (r.searchClear) {
      r.searchClear.addEventListener('click', function () {
        clearSearch();
      });
    }

    r.list.addEventListener('click', function (event) {
      if (closest(event.target, '[data-ow-persona-avatar]')) return;
      var row = closest(event.target, '[data-ow-persona]');
      if (row && r.list.contains(row)) {
        event.preventDefault();
        onRowClick(row.getAttribute('data-ow-persona'));
        return;
      }
      if (closest(event.target, '[data-ow-retry]')) {
        event.preventDefault();
        loadPersonas(true);
        return;
      }
      if (closest(event.target, '[data-ow-clear-search]')) {
        event.preventDefault();
        clearSearch();
      }
    });
    r.list.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      var edit = closest(event.target, '[data-ow-persona-avatar]');
      if (edit) {
        event.preventDefault();
        requestPersonaAvatarImport(edit.getAttribute('data-ow-persona-avatar'));
        return;
      }
      var row = closest(event.target, '[data-ow-persona]');
      if (row) {
        event.preventDefault();
        onRowClick(row.getAttribute('data-ow-persona'));
      }
    });

    if (r.sheetBackdrop) r.sheetBackdrop.addEventListener('click', closeSheet);
    if (r.actionCopy) r.actionCopy.addEventListener('click', copySheetText);
    if (r.actionForward) r.actionForward.addEventListener('click', openForwardPanel);
    if (r.actionTts) r.actionTts.addEventListener('click', speakSheetText);
    if (r.actionImage) r.actionImage.addEventListener('click', textToImageFromSheet);
    if (r.forwardBack) r.forwardBack.addEventListener('click', showActionGrid);
    if (r.forwardList) {
      r.forwardList.addEventListener('click', function (event) {
        var row = closest(event.target, '[data-ow-forward]');
        if (!row || !r.forwardList.contains(row)) return;
        event.preventDefault();
        handleForwardChoice(row.getAttribute('data-ow-forward'));
      });
    }
    if (r.profileClose) r.profileClose.addEventListener('click', closeProfile);
    if (r.profileBackdrop) r.profileBackdrop.addEventListener('click', closeProfile);
    if (r.profileRemove) r.profileRemove.addEventListener('click', removeProfileAvatar);
    if (r.sideMe) {
      r.sideMe.addEventListener('click', function () {
        if (!r.avatarInput) return;
        try { r.avatarInput.click(); } catch (e) {}
      });
    }
    if (r.sideAccount) {
      r.sideAccount.addEventListener('click', function () {
        closeProfile();
        openAccountPanel();
      });
    }
    if (r.sideSponsor) {
      r.sideSponsor.addEventListener('click', function () {
        openSponsorPanel();
      });
    }
    if (r.sideTheme) {
      r.sideTheme.addEventListener('click', function () {
        closeProfile();
        openThemePanel();
      });
    }
    if (r.sideInstallPlugin) {
      r.sideInstallPlugin.addEventListener('click', function () {
        closeProfile();
        installPluginZipFromDrawer();
      });
    }
    if (r.themeClose) r.themeClose.addEventListener('click', closeThemePanel);
    if (r.themeBackdrop) r.themeBackdrop.addEventListener('click', closeThemePanel);
    if (r.themeRefresh) {
      r.themeRefresh.addEventListener('click', function () {
        refreshThemePanel();
      });
    }
    if (r.themeAdd) r.themeAdd.addEventListener('click', addThemeFromPanel);
    if (r.themeList) {
      r.themeList.addEventListener('click', function (event) {
        var row = closest(event.target, '[data-ow-theme]');
        if (!row || !r.themeList.contains(row)) return;
        event.preventDefault();
        selectThemeFromPanel(row.getAttribute('data-ow-theme'));
      });
    }
    if (r.profile) {
      var drawerSwipe = null;
      r.profile.addEventListener('touchstart', function (event) {
        if (!event.touches || event.touches.length !== 1) {
          drawerSwipe = null;
          return;
        }
        drawerSwipe = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      }, { passive: true });
      r.profile.addEventListener('touchmove', function (event) {
        if (!drawerSwipe || !event.touches || event.touches.length !== 1) return;
        var dx = event.touches[0].clientX - drawerSwipe.x;
        var dy = event.touches[0].clientY - drawerSwipe.y;
        if (dx < -64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          drawerSwipe = null;
          closeProfile();
        }
      }, { passive: true });
      r.profile.addEventListener('touchend', function () { drawerSwipe = null; }, { passive: true });
      r.profile.addEventListener('touchcancel', function () { drawerSwipe = null; }, { passive: true });
    }
    if (r.avatarInput) {
      r.avatarInput.addEventListener('change', function () {
        var file = r.avatarInput.files && r.avatarInput.files[0];
        r.avatarInput.value = '';
        if (file) handleAvatarFile(file);
      });
    }
    r.list.setAttribute('data-ow-bound', '1');
  }

  function legacyCopy(text) {
    try {
      var area = doc.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      area.style.top = '0';
      (doc.body || doc.documentElement).appendChild(area);
      area.focus();
      area.select();
      try { area.setSelectionRange(0, text.length); } catch (e) {}
      var ok = doc.execCommand('copy');
      area.parentNode.removeChild(area);
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function copyToClipboard(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        done(true);
      }, function () {
        done(legacyCopy(text));
      });
    } else {
      done(legacyCopy(text));
    }
  }

  function extractMessageText(message) {
    var bubble = message.querySelector('.bubble');
    if (!bubble) return '';
    var clone = bubble.cloneNode(true);
    var junk = clone.querySelectorAll('details, button, .protocol-note');
    for (var i = 0; i < junk.length; i++) {
      if (junk[i].parentNode) junk[i].parentNode.removeChild(junk[i]);
    }
    var answer = clone.querySelector('.chat-answer') || clone;
    var raw = answer.innerText || answer.textContent || '';
    return trim(raw.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n'));
  }

  var textToImageHandler = null;

  function focusElement(el) {
    if (!el || typeof el.focus !== 'function') return;
    try { el.focus({ preventScroll: true }); } catch (e) {
      try { el.focus(); } catch (e2) {}
    }
  }

  function focusFirstIn(container) {
    if (!container) return;
    var nodes = container.querySelectorAll('button:not([disabled])');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].hidden) continue;
      if (closest(nodes[i], '[hidden]')) continue;
      focusElement(nodes[i]);
      return;
    }
  }

  function trapSheetFocus(event) {
    var r = state.refs;
    if (!r.sheet) return;
    var nodes = r.sheet.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    var focusables = [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].hidden) continue;
      if (closest(nodes[i], '[hidden]')) continue;
      focusables.push(nodes[i]);
    }
    if (!focusables.length) {
      event.preventDefault();
      return;
    }
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    var active = doc.activeElement;
    if (event.shiftKey) {
      if (active === first || !r.sheet.contains(active)) {
        event.preventDefault();
        focusElement(last);
      }
    } else if (active === last || !r.sheet.contains(active)) {
      event.preventDefault();
      focusElement(first);
    }
  }

  function positionActionMenu(message, anchorX, anchorY) {
    var r = state.refs;
    if (!r.sheet) return;
    var vw = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 360;
    var vh = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 640;
    var rect = message && typeof message.getBoundingClientRect === 'function' ? message.getBoundingClientRect() : null;
    var w = r.sheet.offsetWidth || 292;
    var h = r.sheet.offsetHeight || 80;
    var margin = 10;
    var gap = 12;
    var ax = typeof anchorX === 'number' && isFinite(anchorX) && anchorX > 0 ? anchorX : (rect ? rect.left + rect.width / 2 : vw / 2);
    if (rect && (ax < rect.left - 28 || ax > rect.right + 28)) {
      ax = rect.left + rect.width / 2;
    }
    var aboveSpace = rect ? rect.top - gap : vh / 2;
    var belowSpace = rect ? vh - rect.bottom - gap : vh / 2;
    var menuAbove = false;
    var top;
    if (rect && aboveSpace >= h + margin) {
      top = rect.top - gap - h;
      menuAbove = true;
    } else if (rect && belowSpace >= h + margin) {
      top = rect.bottom + gap;
      menuAbove = false;
    } else if (aboveSpace >= belowSpace) {
      top = rect ? rect.top - gap - h : vh - h - margin;
      menuAbove = true;
    } else {
      top = rect ? rect.bottom + gap : margin;
      menuAbove = false;
    }
    top = Math.max(margin, Math.min(top, vh - h - margin));
    var left = Math.max(margin, Math.min(ax - w / 2, vw - w - margin));
    r.sheet.style.left = Math.round(left) + 'px';
    r.sheet.style.top = Math.round(top) + 'px';
    r.sheet.classList.toggle('is-above', menuAbove);
    r.sheet.classList.toggle('is-below', !menuAbove);
    if (r.actionArrow) {
      var arrowX = Math.max(18, Math.min(w - 18, ax - left));
      r.actionArrow.style.left = Math.round(arrowX) + 'px';
    }
  }

  function repositionActionMenu() {
    positionActionMenu(state.sheetMessage, state.sheetAnchorX, state.sheetAnchorY);
  }

  function openSheet(message, x, y) {
    if (!message || state.sheetOpen) return false;
    if (message.getAttribute('data-thinking') === '1') return false;
    if (message.classList.contains('error')) return false;
    var text = extractMessageText(message);
    if (!text) return false;
    var isUser = message.classList.contains('user');
    var sender = isUser ? '我' : currentPersonaName();
    var r = state.refs;
    if (!r.sheet || !r.sheetBackdrop) return false;
    state.sheetText = text;
    state.sheetSender = sender;
    state.sheetMessage = message;
    state.sheetAnchorX = typeof x === 'number' ? x : 0;
    state.sheetAnchorY = typeof y === 'number' ? y : 0;
    state.forwardPanelOpen = false;
    state.sheetReturnFocus = doc.activeElement || null;
    if (r.forwardPanel) r.forwardPanel.hidden = true;
    if (r.actionGrid) r.actionGrid.hidden = false;
    r.sheetBackdrop.hidden = false;
    r.sheet.hidden = false;
    state.sheetOpen = true;
    positionActionMenu(message, state.sheetAnchorX, state.sheetAnchorY);
    focusElement(r.actionCopy || r.sheet.querySelector('button'));
    return true;
  }

  function closeSheet() {
    var r = state.refs;
    var restore = state.sheetOpen ? state.sheetReturnFocus : null;
    state.sheetOpen = false;
    state.forwardPanelOpen = false;
    state.sheetText = '';
    state.sheetSender = '';
    state.sheetMessage = null;
    state.sheetAnchorX = 0;
    state.sheetAnchorY = 0;
    state.sheetReturnFocus = null;
    if (r.sheet) {
      r.sheet.hidden = true;
      r.sheet.classList.remove('is-above', 'is-below');
      r.sheet.style.left = '';
      r.sheet.style.top = '';
    }
    if (r.sheetBackdrop) r.sheetBackdrop.hidden = true;
    if (r.forwardPanel) r.forwardPanel.hidden = true;
    if (r.actionGrid) r.actionGrid.hidden = false;
    if (r.actionArrow) r.actionArrow.style.left = '';
    if (restore && restore !== doc.body && typeof restore.focus === 'function') {
      focusElement(restore);
    }
  }

  function copySheetText() {
    var text = state.sheetText;
    if (!trim(text)) {
      closeSheet();
      return;
    }
    copyToClipboard(text, function (ok) {
      closeSheet();
      showToast(ok ? '已复制消息文字' : '复制失败，请稍后重试', !ok);
    });
  }

  function paintForwardAvatar(el, persona) {
    if (!el) return;
    var id = String((persona && persona.id) || '');
    var avatar = personaAvatarUrl(persona);
    el.innerHTML = '';
    el.classList.remove('ow-avatar-whale');
    if (avatar) {
      var img = doc.createElement('img');
      img.src = avatar;
      img.alt = '';
      el.appendChild(img);
      el.classList.add('ow-avatar-has-img');
    } else {
      var whale = doc.createElement('span');
      whale.className = 'ow-avatar-char ow-avatar-whale';
      whale.innerHTML = WHALE_MARK;
      el.appendChild(whale);
      el.classList.remove('ow-avatar-has-img');
      el.classList.add('ow-avatar-whale');
    }
    el.setAttribute('data-ow-forward-avatar', id);
  }

  function renderForwardList() {
    var list = state.refs.forwardList;
    if (!list) return;
    list.innerHTML = '';
    var personas = state.personas || [];
    for (var i = 0; i < personas.length; i++) {
      var p = personas[i];
      if (!p || !p.id) continue;
      var row = doc.createElement('button');
      row.type = 'button';
      row.className = 'ow-forward-target';
      row.setAttribute('data-ow-forward', String(p.id));
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-label', '转发给 ' + (p.name || p.id));
      var av = doc.createElement('span');
      av.className = 'ow-forward-avatar';
      paintForwardAvatar(av, p);
      row.appendChild(av);
      var name = doc.createElement('span');
      name.className = 'ow-forward-name';
      name.textContent = p.name || p.id;
      row.appendChild(name);
      if (String(p.id) === String(state.activeId)) {
        var badge = doc.createElement('span');
        badge.className = 'ow-forward-badge';
        badge.textContent = '当前';
        row.appendChild(badge);
      }
      list.appendChild(row);
    }
    if (!personas.length) {
      var empty = doc.createElement('div');
      empty.className = 'ow-forward-empty';
      empty.textContent = '暂无可转发的人格';
      list.appendChild(empty);
    }
    var share = doc.createElement('button');
    share.type = 'button';
    share.className = 'ow-forward-target is-share';
    share.setAttribute('data-ow-forward', '__share');
    share.setAttribute('role', 'listitem');
    share.setAttribute('aria-label', '系统分享');
    var shareIco = doc.createElement('span');
    shareIco.className = 'ow-forward-avatar is-share';
    shareIco.innerHTML = ico('share');
    share.appendChild(shareIco);
    var shareName = doc.createElement('span');
    shareName.className = 'ow-forward-name';
    shareName.textContent = '系统分享';
    share.appendChild(shareName);
    list.appendChild(share);
  }

  function openForwardPanel() {
    if (!state.sheetOpen || state.forwardPanelOpen) return;
    var r = state.refs;
    renderForwardList();
    state.forwardPanelOpen = true;
    if (r.actionGrid) r.actionGrid.hidden = true;
    if (r.forwardPanel) r.forwardPanel.hidden = false;
    repositionActionMenu();
    focusFirstIn(r.forwardPanel);
  }

  function showActionGrid() {
    if (!state.sheetOpen) return;
    var r = state.refs;
    state.forwardPanelOpen = false;
    if (r.forwardPanel) r.forwardPanel.hidden = true;
    if (r.actionGrid) r.actionGrid.hidden = false;
    repositionActionMenu();
    focusElement(r.actionForward);
  }

  function shareTextExternal(text) {
    var value = String(text == null ? '' : text);
    if (!trim(value)) return false;
    var native = window.OhWhaleNative;
    if (native && typeof native.shareText === 'function') {
      try {
        if (native.shareText(value) !== false) {
          showToast('已打开系统分享', false);
          return true;
        }
      } catch (e) {}
    }
    if (navigator && typeof navigator.share === 'function') {
      try {
        navigator.share({ text: value }).then(function () {}, function () {});
        showToast('已打开系统分享', false);
        return true;
      } catch (e2) {}
    }
    showToast('当前环境不支持系统分享', true);
    return false;
  }

  function canForwardNow() {
    var form = $('chat-form');
    var input = $('chat-input');
    var send = $('send');
    if (!form || !input || !send) return false;
    if (send.disabled) return false;
    if (isChatBusy()) return false;
    return true;
  }

  function forwardIntoCurrentChat(text) {
    var value = String(text == null ? '' : text);
    if (!trim(value)) return false;
    if (!canForwardNow()) return false;
    var input = $('chat-input');
    var form = $('chat-form');
    if (!input || !form) return false;
    input.value = value;
    try {
      if (typeof Event === 'function') input.dispatchEvent(new Event('input', { bubbles: true }));
      else if (typeof input.oninput === 'function') input.oninput({ target: input });
    } catch (e) {
      try { if (typeof input.oninput === 'function') input.oninput({ target: input }); } catch (e2) {}
    }
    try {
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else if (typeof Event === 'function') form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      else if (typeof form.onsubmit === 'function') form.onsubmit({ preventDefault: function () {}, target: form });
    } catch (e3) {
      return false;
    }
    return true;
  }

  function forwardCurrentWithWait(text, target) {
    var name = (target && target.name) || state.activeName || '当前人格';
    if (forwardIntoCurrentChat(text)) {
      showToast('已转发给 ' + name, false);
      return;
    }
    var started = Date.now();
    var timer = setInterval(function () {
      if (forwardIntoCurrentChat(text)) {
        clearInterval(timer);
        showToast('已转发给 ' + name, false);
        return;
      }
      if (Date.now() - started > PENDING_FORWARD_TIMEOUT) {
        clearInterval(timer);
        showToast('转发超时：当前对话暂不可用，请稍后再试', true);
      }
    }, 260);
  }

  function stopForwardWatch() {
    if (state.forwardWatchTimer) {
      clearInterval(state.forwardWatchTimer);
      state.forwardWatchTimer = null;
    }
  }

  function watchForwardSwitch(targetId) {
    stopForwardWatch();
    var emptySince = 0;
    var started = Date.now();
    state.forwardWatchTimer = setInterval(function () {
      var raw = storeGet(PENDING_FORWARD_KEY);
      if (!raw) {
        stopForwardWatch();
        return;
      }
      var pending = null;
      try { pending = JSON.parse(raw); } catch (e) {}
      if (!pending || String(pending.personaId) !== String(targetId)) {
        stopForwardWatch();
        return;
      }
      var now = Date.now();
      if (now - started > 12000) {
        stopForwardWatch();
        storeRemove(PENDING_FORWARD_KEY);
        showToast('切换人格超时，转发未完成', true);
        return;
      }
      if (state.switchingId) {
        emptySince = 0;
        return;
      }
      if (!emptySince) {
        emptySince = now;
        return;
      }
      if (now - emptySince > 1600) {
        stopForwardWatch();
        storeRemove(PENDING_FORWARD_KEY);
        showToast('切换人格失败，转发未完成', true);
      }
    }, 400);
  }

  function handleForwardChoice(value) {
    var text = state.sheetText;
    if (!trim(text)) {
      closeSheet();
      return;
    }
    if (value === '__share') {
      closeSheet();
      shareTextExternal(text);
      return;
    }
    var target = findPersona(value);
    if (!target) {
      showToast('目标人格不存在', true);
      return;
    }
    if (String(target.id) === String(state.activeId)) {
      closeSheet();
      forwardCurrentWithWait(text, target);
      return;
    }
    storeSet(PENDING_FORWARD_KEY, JSON.stringify({
      personaId: String(target.id),
      text: text,
      createdAt: Date.now()
    }));
    closeSheet();
    if (state.switchingId) {
      storeRemove(PENDING_FORWARD_KEY);
      showToast('正在切换人格，请稍后再转发', true);
      return;
    }
    if (isChatBusy()) {
      storeRemove(PENDING_FORWARD_KEY);
      showToast('正在回复中，请稍候再转发', true);
      return;
    }
    showToast('正在切换到 ' + (target.name || target.id) + ' 并转发…', false);
    switchPersona(target.id);
    if (String(state.switchingId) !== String(target.id)) {
      stopForwardWatch();
      storeRemove(PENDING_FORWARD_KEY);
      showToast('切换人格失败，转发未完成', true);
      return;
    }
    watchForwardSwitch(target.id);
  }

  function consumePendingForward() {
    var raw = storeGet(PENDING_FORWARD_KEY);
    if (!raw) return;
    var pending = null;
    try { pending = JSON.parse(raw); } catch (e) {}
    if (!pending || !pending.personaId || !trim(pending.text || '')) {
      storeRemove(PENDING_FORWARD_KEY);
      return;
    }
    var createdAt = Number(pending.createdAt) || 0;
    if (!createdAt || Date.now() - createdAt > PENDING_FORWARD_TIMEOUT) {
      storeRemove(PENDING_FORWARD_KEY);
      showToast('转发已超时，请重新操作', true);
      return;
    }
    if (!state.booted || state.screen !== 'chat') return;
    if (!state.loaded || state.loading) return;
    if (location.hash !== '#chat') return;
    if (!$('messages') || !$('chat-form') || !$('chat-input')) return;
    if (state.switchingId || storeGet(SWITCH_KEY)) return;
    var targetId = String(pending.personaId);
    if (String(state.activeId) !== targetId) {
      if (!findPersona(targetId)) {
        storeRemove(PENDING_FORWARD_KEY);
        showToast('转发失败：目标人格不存在', true);
        return;
      }
      storeRemove(PENDING_FORWARD_KEY);
      showToast('转发失败：未能切换到目标人格', true);
      return;
    }
    if (isChatBusy()) return;
    var send = $('send');
    if (!send || send.disabled) return;
    if (!forwardIntoCurrentChat(pending.text)) return;
    storeRemove(PENDING_FORWARD_KEY);
    var target = findPersona(targetId);
    showToast('已转发给 ' + ((target && target.name) || state.activeName || '当前人格'), false);
  }

  function speakSheetText() {
    var text = state.sheetText;
    var message = state.sheetMessage;
    closeSheet();
    if (!trim(text)) return;
    if (ttsCloudConfigured()) {
      speakTtsFromMessage(message, text);
      return;
    }
    window.OhWhaleTTS.speak(text);
  }

  function currentSessionName() {
    var id = String(state.currentSessionId || '');
    if (!id) return '';
    for (var i = 0; i < state.sessions.length; i++) {
      var row = state.sessions[i];
      if (row && String(row.id) === id) return String(row.name || '');
    }
    return '';
  }

  function registerTextToImageHandler(handler) {
    if (typeof handler !== 'function') return function () {};
    textToImageHandler = handler;
    try { window.OhWhaleTextToImage = handler; } catch (e) {}
    return function () {
      if (textToImageHandler === handler) {
        textToImageHandler = null;
        if (window.OhWhaleTextToImage === handler) {
          try { window.OhWhaleTextToImage = null; } catch (e) {}
        }
      }
    };
  }

  function requestTextToImage(text, context) {
    var value = String(text == null ? '' : text);
    if (!trim(value)) {
      showToast('没有可生成图片的文字', true);
      return false;
    }
    context = context || {};
    var personaId = String(context.personaId || state.activeId || '');
    var persona = findPersona(personaId);
    var detail = {
      text: value,
      personaId: personaId,
      personaName: (persona && persona.name) || state.activeName || '',
      sender: String(context.sender || state.sheetSender || state.activeName || ''),
      sessionId: String(context.sessionId || state.currentSessionId || ''),
      sessionName: currentSessionName()
    };
    var canceled = false;
    try {
      var evt;
      if (typeof CustomEvent === 'function') {
        evt = new CustomEvent('ohwhale:text-to-image', { detail: detail, bubbles: true, cancelable: true });
      } else {
        evt = doc.createEvent('CustomEvent');
        evt.initCustomEvent('ohwhale:text-to-image', true, true, detail);
      }
      canceled = doc.dispatchEvent(evt) === false;
    } catch (e) {}
    if (canceled) return true;
    var handler = null;
    if (typeof window.OhWhaleTextToImage === 'function') handler = window.OhWhaleTextToImage;
    else if (typeof textToImageHandler === 'function') handler = textToImageHandler;
    if (!handler) {
      showToast('文生图接口已预留，安装支持的动作插件后可用', true);
      return false;
    }
    try {
      var result = handler(detail);
      if (result && typeof result.then === 'function') {
        result.then(function (url) {
          if (typeof url === 'string' && url) showToast('文生图已返回图片', false);
        }, function (error) {
          showToast('文生图失败：' + ((error && error.message) || '请稍后重试'), true);
        });
      }
      return true;
    } catch (e2) {
      showToast('文生图失败：' + ((e2 && e2.message) || '请稍后重试'), true);
      return false;
    }
  }

  function textToImageFromSheet() {
    var text = state.sheetText;
    var context = {
      sender: state.sheetSender,
      personaId: state.activeId || '',
      sessionId: state.currentSessionId || ''
    };
    closeSheet();
    window.OhWhale.requestTextToImage(text, context);
  }

  function pressCancel() {
    if (!state.press) return;
    if (state.press.timer) clearTimeout(state.press.timer);
    if (state.press.message) state.press.message.classList.remove('ow-pressing');
    state.press = null;
  }

  function pressStart(x, y, message) {
    pressCancel();
    if (!message || state.sheetOpen || !state.booted || state.screen !== 'chat') return;
    if (message.getAttribute('data-thinking') === '1' || message.classList.contains('error')) return;
    if (!extractMessageText(message)) return;
    state.longPressTriggered = false;
    state.blockNextClick = false;
    state.press = {
      x: x,
      y: y,
      message: message,
      timer: setTimeout(function () {
        var pending = state.press;
        state.press = null;
        if (!pending) return;
        if (pending.message) pending.message.classList.remove('ow-pressing');
        state.longPressTriggered = true;
        state.blockNextClick = true;
        if (!openSheet(pending.message, pending.x, pending.y)) {
          state.longPressTriggered = false;
          state.blockNextClick = false;
        }
      }, 520)
    };
    message.classList.add('ow-pressing');
  }

  function pressMove(x, y) {
    if (!state.press) return;
    if (Math.abs(x - state.press.x) > 9 || Math.abs(y - state.press.y) > 9) pressCancel();
  }

  function isInteractiveTarget(target) {
    return !!closest(target, 'a, button, input, textarea, select, summary, label');
  }

  function onTouchStart(event) {
    if (!state.booted || state.sheetOpen) return;
    if (!event.touches || event.touches.length !== 1) {
      pressCancel();
      return;
    }
    var t = event.touches[0];
    var message = closest(event.target, '#messages .message');
    if (!message || isInteractiveTarget(event.target)) {
      pressCancel();
      return;
    }
    state.longPressTriggered = false;
    state.blockNextClick = false;
    pressStart(t.clientX, t.clientY, message);
  }

  function onTouchMove(event) {
    if (!state.press || !event.touches || !event.touches.length) return;
    var t = event.touches[0];
    pressMove(t.clientX, t.clientY);
  }

  function onTouchEnd(event) {
    var hadPress = !!state.press;
    pressCancel();
    if (state.longPressTriggered) {
      state.longPressTriggered = false;
      state.blockNextClick = false;
      if (event.cancelable) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    } else if (hadPress) {
      state.blockNextClick = false;
    }
  }

  function onMouseDown(event) {
    if (!state.booted || state.sheetOpen) return;
    if (event.button !== 0) return;
    var message = closest(event.target, '#messages .message');
    if (!message || isInteractiveTarget(event.target)) return;
    pressStart(event.clientX, event.clientY, message);
  }

  function onMouseMove(event) {
    if (state.press) pressMove(event.clientX, event.clientY);
  }

  function onMouseUp() {
    pressCancel();
  }

  function handleBack() {
    if (state.switchingId) return true;
    if (state.sponsorOpen) {
      closeSponsorPanel();
      return true;
    }
    if (state.accountOpen) {
      closeAccountPanel();
      return true;
    }
    if (state.pluginsOpen) {
      closePluginsPanel();
      return true;
    }
    if (state.themePanelOpen) {
      closeThemePanel();
      return true;
    }
    if (state.profileOpen) {
      closeProfile();
      return true;
    }
    if (state.sheetOpen) {
      if (state.forwardPanelOpen) showActionGrid();
      else closeSheet();
      return true;
    }
    if (doc.body && doc.body.classList.contains('sidebar-open')) {
      closeMenu();
      return true;
    }
    if (location.hash !== '#chat') {
      try {
        location.hash = '#chat';
      } catch (e) {}
      return true;
    }
    if (state.booted && state.screen === 'chat') {
      openPicker();
      return true;
    }
    return false;
  }

  function bindGlobalOnce() {
    if (state.globalBound) return;
    state.globalBound = true;
    applyMinimalUI();
    applyComposerChipsUI();
    updateExtensionPageClass();

    doc.addEventListener('touchstart', onTouchStart, { passive: true });
    doc.addEventListener('touchmove', onTouchMove, { passive: true });
    doc.addEventListener('touchend', onTouchEnd, { passive: false });
    doc.addEventListener('touchcancel', function () {
      state.longPressTriggered = false;
      state.blockNextClick = false;
      pressCancel();
    }, { passive: true });
    doc.addEventListener('mousedown', onMouseDown);
    doc.addEventListener('mousemove', onMouseMove);
    doc.addEventListener('mouseup', onMouseUp);
    doc.addEventListener('click', handleGlobalRefreshClick, true);
    doc.addEventListener('click', function (event) {
      if (state.blockNextClick) {
        var target = event.target;
        var inActionMenu = false;
        try {
          if (state.refs.sheet && state.refs.sheet.contains && state.refs.sheet.contains(target)) inActionMenu = true;
          if (state.refs.sheetBackdrop && state.refs.sheetBackdrop.contains && state.refs.sheetBackdrop.contains(target)) inActionMenu = true;
        } catch (e) {}
        if (inActionMenu) {
          state.blockNextClick = false;
          return;
        }
        state.blockNextClick = false;
        state.longPressTriggered = false;
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    doc.addEventListener('click', function (event) {
      if (state.blockNextClick) return;
      var edit = closest(event.target, '[data-ow-persona-avatar]');
      if (edit) {
        event.preventDefault();
        event.stopPropagation();
        requestPersonaAvatarImport(edit.getAttribute('data-ow-persona-avatar'));
        return;
      }
      var mine = closest(event.target, '#messages .message.user .mini-avatar, #shell .topbar .avatar');
      if (mine) {
        event.preventDefault();
        event.stopPropagation();
        openProfile();
      }
    }, true);
    doc.addEventListener('scroll', function (event) {
      pressCancel();
      if (!state.sheetOpen) return;
      var r = state.refs;
      if (r.sheet && event.target && r.sheet.contains && r.sheet.contains(event.target)) return;
      if (r.forwardList && event.target && event.target === r.forwardList) return;
      closeSheet();
    }, true);
    window.addEventListener('resize', function () {
      if (state.sheetOpen) closeSheet();
      if (state.themePanelOpen) closeThemePanel();
      updateExtensionPageClass();
      if (location.hash !== '#chat') ensureExtensionFrameFit();
    });
    doc.addEventListener('contextmenu', function (event) {
      var message = closest(event.target, '#messages .message');
      if (message && state.booted && !isInteractiveTarget(event.target)) {
        event.preventDefault();
        if (!state.sheetOpen) openSheet(message, event.clientX, event.clientY);
      }
    });
    doc.addEventListener('keydown', function (event) {
      if (event.key === 'Tab' && state.sheetOpen) {
        trapSheetFocus(event);
        return;
      }
      if (event.key !== 'Escape') return;
      if (state.sponsorOpen) closeSponsorPanel();
      else if (state.accountOpen) closeAccountPanel();
      else if (state.pluginsOpen) closePluginsPanel();
      else if (state.themePanelOpen) closeThemePanel();
      else if (state.profileOpen) closeProfile();
      else if (state.sheetOpen) {
        if (state.forwardPanelOpen) showActionGrid();
        else closeSheet();
      } else if (doc.body && doc.body.classList.contains('sidebar-open')) closeMenu();
    });
    doc.addEventListener('click', function (event) {
      var link = closest(event.target, '#sidebar a[data-page]');
      if (!link) return;
      var page = link.getAttribute('data-page');
      closeMenu();
      closeAccountPanel();
      closePluginsPanel();
      closeProfile();
      if (page === 'chat') {
        storeSet(SCREEN_KEY, 'chat');
        state.screen = 'chat';
        if (location.hash === '#chat') {
          event.preventDefault();
          if (state.booted) {
            applyScreenClasses();
            syncChatHeader();
            scrollChatToBottom();
          }
        }
      }
    }, true);
    doc.addEventListener('click', function (event) {
      var target = event.target;
      if (!target) return;
      if (closest(target, '#ow-deepthinking-toggle')) {
        event.preventDefault();
        toggleDeepThinking();
        return;
      }
      if (closest(target, '#ow-websearch-toggle')) {
        event.preventDefault();
        toggleWebSearch();
      }
    });
    doc.addEventListener('click', function (event) {
      var button = closest(event.target, '#messages .ow-tts-bubble');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      toggleTtsPlayback(button.getAttribute('data-ow-tts-key') || '');
    }, true);
    window.addEventListener('hashchange', function () {
      closeMenu();
      closeAccountPanel();
      closePluginsPanel();
      closeProfile();
      if (pageFromLocation() === 'chat') {
        state.screen = 'chat';
        storeSet(SCREEN_KEY, 'chat');
        if (state.booted) applyScreenClasses();
        tryBoot();
      } else {
        tryBoot();
      }
      refreshMinimalPluginState();
      refreshComposerModelConfig();
      refreshComposerSession();
      updateExtensionPageClass();
      if (location.hash !== '#chat') ensureExtensionFrameFit();
    });
    doc.addEventListener('visibilitychange', function () {
      if (doc.visibilityState === 'visible') {
        refreshAccountStatusOnReturn();
        refreshMinimalPluginOnReturn();
        applyComposerChipsUI();
        updateExtensionPageClass();
      }
    });
    window.addEventListener('focus', function () {
      refreshAccountStatusOnReturn();
      refreshMinimalPluginOnReturn();
      applyComposerChipsUI();
      updateExtensionPageClass();
    });
    window.addEventListener('pagehide', function () {
      ttsShutdown();
    });
    window.addEventListener('beforeunload', function () {
      ttsShutdown();
    });
  }

  function syncMode() {
    var shell = $('shell');
    // The console login page is gone: the shell becomes visible directly, so
    // never gate any mode machine on the old login DOM.
    var loggedIn = !!(shell && !shell.hidden);
    var isChatHash = location.hash === '#chat';
    var chatReady = !!(loggedIn && isChatHash && $('messages') && $('chat-form'));
    var active = !!(state.booted && chatReady);
    if (doc.documentElement) doc.documentElement.classList.toggle('qq-mode', active);
    if (doc.body) {
      doc.body.classList.toggle('qq-mode', active);
      doc.body.classList.toggle('ow-ready', active);
      doc.body.classList.toggle('ow-console-mode', !!(loggedIn && !isChatHash));
    }
    state.consoleMode = !!(loggedIn && !isChatHash);
    updateExtensionPageClass();
    if (active) ttsOnEnterChat();
    else ttsOnLeaveChat();
    if (!active) {
      if (!loggedIn) {
        closeAccountPanel();
        closePluginsPanel();
        closeProfile();
      }
      closeSheet();
      closeThemePanel();
      pressCancel();
      if (!loggedIn) closeMenu();
    }
    return active;
  }

  function tryBoot() {
    if (!doc.body) return;
    var shell = $('shell');
    if (!shell || shell.hidden) {
      syncMode();
      return;
    }
    if (doc.documentElement) doc.documentElement.classList.add('ow-branded');
    doc.body.classList.add('ow-branded');
    ensureMenuBinding();
    ensureSidebarVersion();
    ensureAccountBootCheck();
    bindGlobalOnce();
    consumeAccountReloadNotice();
    if (!state.minimalBootChecked) {
      state.minimalBootChecked = true;
      refreshMinimalPluginState();
    }
    // Every non-chat route is the REAL WhaleLife console page (overview,
    // models, bindings, personas, memory, plugins, logs). Do not redirect it
    // back to #chat; only the chat route gets the Oh Whale chat/first screen.
    if (location.hash !== '#chat') {
      syncMode();
      syncGlobalAvatars();
      ensureExtensionFrameFit();
      ensureExtensionContentObserver();
      consumePendingForward();
      try {
        doc.title = APP_NAME + ' · ' + (PAGE_TITLES[pageFromLocation()] || '控制台');
      } catch (e) {}
      markPageReady();
      return;
    }
    if (!$('messages') || !$('chat-form')) {
      syncMode();
      return;
    }

    ensureRoot();

    if (!state.booted) {
      state.booted = true;
      var switched = storeGet(SWITCH_KEY);
      if (switched) {
        storeRemove(SWITCH_KEY);
        state.screen = 'chat';
        storeSet(SCREEN_KEY, 'chat');
      } else {
        // Normal launch opens the persona picker. When signed out, the
        // DeepSeek login panel opens over it once the account check resolves.
        state.screen = 'picker';
        storeSet(SCREEN_KEY, 'picker');
      }
      applyScreenClasses();
      syncChatHeader();
      loadPersonas(false);
      maybeShowLoginGate();
    }

    if (syncMode()) {
      applyScreenClasses();
      syncChatHeader();
      ensureChatDomObserver();
      ensureMessageObserver();
      stripMinimalDirectives($('messages'));
      cleanStreamingSegmentMarkers($('messages'));
      segmentAssistantMessages($('messages'));
      cleanSegmentedAssistantResidue($('messages'));
      syncMessageAvatars($('messages'));
      syncTtsBubbles($('messages'));
      syncGlobalAvatars();
      applyComposerChipsUI();
      state.observedBox = $('messages');
      state.observedForm = $('chat-form');
      consumePendingForward();
      markPageReady();
    }
  }

  function remount() {
    tryBoot();
  }

  function ttsCloudConfigured() {
    return !!(state.config && state.config.bindings && state.config.bindings.tts);
  }

  function ttsSignatureNow() {
    return String(state.currentSessionId || '') + '|' + String(state.activeId || '');
  }

  function ttsHasState() {
    if (ttsAudio || ttsAudioKey || ttsPlayingKey || ttsPausedKey) return true;
    for (var key in ttsCache) {
      if (Object.prototype.hasOwnProperty.call(ttsCache, key)) return true;
    }
    for (var pendingKey in ttsPending) {
      if (Object.prototype.hasOwnProperty.call(ttsPending, pendingKey)) return true;
    }
    return false;
  }

  function ttsEnsureScope() {
    var scope = ttsSignatureNow();
    if (ttsScope === scope) return;
    var hadScope = ttsScope !== '';
    ttsScope = scope;
    if (hadScope && ttsHasState()) resetTtsState();
  }

  function ttsOnEnterChat() {
    ttsChatActive = true;
    ttsEnsureScope();
  }

  function ttsOnLeaveChat() {
    if (!ttsChatActive && !ttsHasState()) return;
    ttsChatActive = false;
    resetTtsState();
  }

  function ttsShutdown() {
    ttsChatActive = false;
    resetTtsState();
  }

  function ttsTextHash(value) {
    var text = String(value == null ? '' : value).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    var h1 = 2166136261, h2 = 5381;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul ? Math.imul(h1, 16777619) : ((h1 * 16777619) | 0);
      h2 = ((h2 << 5) + h2 + code) | 0;
    }
    return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
  }

  function ttsMessageBase(message) {
    if (!message || !message.getAttribute) return '';
    var base = message.getAttribute('data-detail-key') || '';
    if (!base) {
      var mid = message.getAttribute('data-mid') || '';
      if (mid) base = 'm:' + String(state.currentSessionId || '') + ':' + mid;
    }
    if (base) {
      var segment = message.getAttribute('data-ow-segment-index');
      if (segment !== null && segment !== '') base += ':s' + segment;
    }
    return base;
  }

  function removeTtsBubbles(root) {
    var scope = root || doc;
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    var nodes = scope.querySelectorAll('.ow-tts-bubble');
    for (var i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i] && nodes[i].parentNode) nodes[i].parentNode.removeChild(nodes[i]);
    }
  }

  function bubbleTtsButton(bubble) {
    if (!bubble) return null;
    var children = bubble.children || [];
    for (var i = 0; i < children.length; i++) {
      if (children[i] && children[i].classList && children[i].classList.contains('ow-tts-bubble')) return children[i];
    }
    return null;
  }

  function applyTtsButtonState(button) {
    if (!button) return;
    var key = button.getAttribute('data-ow-tts-key') || '';
    var playing = !!key && key === ttsPlayingKey && !!ttsAudio && !ttsAudio.paused && !ttsAudio.ended;
    var paused = !!key && key === ttsPausedKey && !playing;
    button.classList.toggle('is-playing', playing);
    button.classList.toggle('is-paused', paused);
    button.setAttribute('aria-pressed', playing ? 'true' : 'false');
    var label = playing ? '暂停语音' : paused ? '继续播放语音' : '播放语音';
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
  }

  function syncTtsPlaybackUI() {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var nodes = doc.querySelectorAll('#messages .ow-tts-bubble');
    for (var i = 0; i < nodes.length; i++) applyTtsButtonState(nodes[i]);
  }

  function createTtsButton(key) {
    var button = doc.createElement('button');
    button.type = 'button';
    button.className = 'ow-tts-bubble';
    button.setAttribute('data-ow-tts-key', key);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', '播放语音');
    button.setAttribute('title', '播放语音');
    button.innerHTML = ico('volume');
    return button;
  }

  function syncTtsBubbles(root) {
    ttsEnsureScope();
    if (!root) root = $('messages');
    if (!root || typeof root.querySelectorAll !== 'function') return;
    var cacheKeys = Object.keys(ttsCache);
    if (!cacheKeys.length) {
      removeTtsBubbles(root);
      return;
    }
    var bases = Object.create(null);
    for (var i = 0; i < cacheKeys.length; i++) {
      var entry = ttsCache[cacheKeys[i]];
      if (entry && entry.base) bases[entry.base] = true;
    }
    var keyed = Object.create(null);
    var messages = root.querySelectorAll('.message');
    for (var mi = 0; mi < messages.length; mi++) {
      var message = messages[mi];
      var bubble = message.querySelector('.bubble');
      if (!bubble) continue;
      var existing = bubbleTtsButton(bubble);
      var base = ttsMessageBase(message);
      if (!base || !bases[base] || message.getAttribute('data-thinking') === '1' || message.classList.contains('error')) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        continue;
      }
      var text = extractMessageText(message);
      if (!trim(text)) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        continue;
      }
      var key = base + '|' + ttsTextHash(text);
      if (!ttsCache[key]) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        continue;
      }
      if (existing && existing.getAttribute('data-ow-tts-key') !== key) {
        if (existing.parentNode) existing.parentNode.removeChild(existing);
        existing = null;
      }
      if (!keyed[key]) keyed[key] = [];
      keyed[key].push({ bubble: bubble, button: existing });
    }
    for (var foundKey in keyed) {
      if (!Object.prototype.hasOwnProperty.call(keyed, foundKey) || !ttsCache[foundKey]) continue;
      var list = keyed[foundKey];
      for (var li = 0; li < list.length; li++) {
        var item = list[li];
        if (li !== list.length - 1) {
          if (item.button && item.button.parentNode) item.button.parentNode.removeChild(item.button);
          continue;
        }
        var button = item.button;
        if (!button) {
          button = createTtsButton(foundKey);
          item.bubble.appendChild(button);
        }
        applyTtsButtonState(button);
      }
    }
  }

  function getTtsAudio() {
    if (ttsAudio) return ttsAudio;
    if (typeof Audio !== 'function') return null;
    try {
      var audio = new Audio();
      audio.preload = 'auto';
      audio.addEventListener('ended', function () {
        if (ttsAudio !== audio) return;
        ttsPlayingKey = '';
        ttsPausedKey = '';
        ttsAudioKey = '';
        try { audio.currentTime = 0; } catch (e) {}
        syncTtsPlaybackUI();
      });
      audio.addEventListener('error', function () {
        if (ttsAudio !== audio) return;
        var hadKey = ttsAudioKey || ttsPlayingKey;
        ttsPlayingKey = '';
        ttsPausedKey = '';
        ttsAudioKey = '';
        syncTtsPlaybackUI();
        if (hadKey) notifyToast('语音播放失败，请重新转语音', true);
      });
      ttsAudio = audio;
    } catch (e) {
      ttsAudio = null;
    }
    return ttsAudio;
  }

  function stopTtsPlayback() {
    if (ttsAudio) {
      try { ttsAudio.pause(); } catch (e) {}
    }
    ttsPlayingKey = '';
    ttsPausedKey = '';
    ttsAudioKey = '';
    syncTtsPlaybackUI();
  }

  function resetTtsState() {
    ttsEpoch++;
    ttsPending = Object.create(null);
    stopTtsPlayback();
    if (ttsAudio) {
      try { ttsAudio.removeAttribute('src'); } catch (e) {}
      try { ttsAudio.load(); } catch (e2) {}
    }
    var urls = [];
    for (var key in ttsCache) {
      if (!Object.prototype.hasOwnProperty.call(ttsCache, key)) continue;
      var entry = ttsCache[key];
      if (entry && entry.url) urls.push(entry.url);
    }
    ttsCache = Object.create(null);
    for (var i = 0; i < urls.length; i++) {
      try {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function')
          URL.revokeObjectURL(urls[i]);
      } catch (e3) {}
    }
    removeTtsBubbles();
  }

  function ttsStartAudio(audio, key) {
    ttsPausedKey = '';
    ttsPlayingKey = key;
    syncTtsPlaybackUI();
    var result = null;
    try {
      result = audio.play();
    } catch (error) {
      if (ttsAudioKey === key) {
        ttsPlayingKey = '';
        ttsPausedKey = '';
        syncTtsPlaybackUI();
        notifyToast('无法播放语音，请检查音量或重新转语音', true);
      }
      return;
    }
    if (result && typeof result.then === 'function') {
      result.then(function () {}, function (error) {
        if (ttsAudioKey !== key) return;
        ttsPlayingKey = '';
        ttsPausedKey = '';
        syncTtsPlaybackUI();
        if (error && error.name === 'AbortError') return;
        notifyToast('无法播放语音，请检查音量或重新转语音', true);
      });
    }
  }

  function toggleTtsPlayback(rawKey) {
    ttsEnsureScope();
    var key = String(rawKey || '');
    var entry = ttsCache[key];
    if (!entry || !entry.url) {
      syncTtsBubbles();
      return;
    }
    var audio = getTtsAudio();
    if (!audio) {
      notifyToast('当前设备不支持播放语音', true);
      return;
    }
    speakNativeStopQuietly();
    if (ttsAudioKey === key) {
      if (!audio.paused && !audio.ended) {
        try { audio.pause(); } catch (e) {}
        ttsPlayingKey = '';
        ttsPausedKey = key;
        syncTtsPlaybackUI();
        return;
      }
      if (audio.ended || (audio.duration && isFinite(audio.duration) && audio.currentTime >= audio.duration)) {
        try { audio.currentTime = 0; } catch (e2) {}
      }
      ttsStartAudio(audio, key);
      return;
    }
    ttsPlayingKey = '';
    ttsPausedKey = '';
    try { audio.pause(); } catch (e3) {}
    try { audio.currentTime = 0; } catch (e4) {}
    ttsAudioKey = key;
    try {
      audio.src = entry.url;
    } catch (e5) {
      ttsAudioKey = '';
      notifyToast('无法播放语音，请重新转语音', true);
      return;
    }
    try { audio.load(); } catch (e6) {}
    ttsStartAudio(audio, key);
  }

  function storeTtsBlob(key, base, text, blob) {
    if (!blob || typeof blob.size !== 'number' || blob.size <= 0)
      throw new Error('语音合成服务返回了空音频');
    if (blob.size > TTS_MAX_AUDIO_BYTES)
      throw new Error('语音合成音频过大，请缩短文本后重试');
    var audioBlob = blob;
    var type = '';
    try { type = String(blob.type || '').toLowerCase(); } catch (e) {}
    if (type.indexOf('audio/') !== 0) {
      type = 'audio/mpeg';
      try { audioBlob = new Blob([blob], { type: type }); } catch (e2) { audioBlob = blob; }
    }
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function')
      throw new Error('当前设备不支持播放云端语音');
    var url = URL.createObjectURL(audioBlob);
    var existing = ttsCache[key];
    if (existing) {
      if (ttsAudioKey === key) stopTtsPlayback();
      if (existing.url && existing.url !== url && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(existing.url); } catch (e3) {}
      }
    }
    ttsCache[key] = { key: key, base: base, text: text, blob: audioBlob, url: url };
    return ttsCache[key];
  }

  function synthesizeTts(text, options) {
    var payload = {
      text: String(text == null ? '' : text),
      voice: (options && options.voice) || 'default',
      format: (options && options.format) || 'audio/mpeg'
    };
    return fetch(TTS_ENDPOINT, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (response) {
      if (!response.ok) {
        var status = response.status || 0;
        return response.text().then(function (raw) {
          var message = '';
          if (raw) {
            try {
              var data = JSON.parse(raw);
              if (data && typeof data.error === 'string') message = data.error;
              else if (data && data.error && typeof data.error.message === 'string') message = data.error.message;
            } catch (e) {}
          }
          message = trim(message);
          if (!message) message = status ? ('HTTP ' + status) : '请求失败';
          throw new Error(message.replace(/\s+/g, ' ').slice(0, 200));
        }, function () {
          throw new Error(status ? ('HTTP ' + status) : '请求失败');
        });
      }
      var contentType = '';
      try { contentType = String(response.headers.get('Content-Type') || '').toLowerCase(); } catch (e2) {}
      if (contentType && contentType.indexOf('audio/') !== 0)
        throw new Error('语音合成服务返回了无效的音频响应');
      return response.blob().then(function (blob) {
        if (!blob || !blob.size) throw new Error('语音合成服务返回了空音频');
        if (blob.size > TTS_MAX_AUDIO_BYTES) throw new Error('语音合成音频过大，请缩短文本后重试');
        return blob;
      });
    }, function () {
      throw new Error('网络请求失败，请检查网络后重试');
    });
  }

  function speakNativeStopQuietly() {
    var native = window.OhWhaleNative;
    if (native && typeof native.stopSpeaking === 'function') {
      try { native.stopSpeaking(); } catch (e) {}
    }
  }

  function speakNativeText(text, opts) {
    var options = opts || {};
    var native = window.OhWhaleNative;
    speakNativeStopQuietly();
    if (native && typeof native.speakText === 'function') {
      var ok = false;
      try { ok = native.speakText(text) !== false; } catch (e) { ok = false; }
      if (ok) {
        if (options.toast !== false) notifyToast(options.okMessage || '正在转语音…', false);
        return { ok: true, missing: false };
      }
      if (options.toast !== false) notifyToast(options.failMessage || '转语音失败，请稍后重试', true);
      return { ok: false, missing: false };
    }
    if (options.toast !== false) notifyToast(options.missingMessage || '当前设备不支持转语音，请更新哦鲸鲸 App', true);
    return { ok: false, missing: true };
  }

  function handleTtsCloudFailure(text, error) {
    var detail = error && error.message ? String(error.message) : '';
    detail = detail.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (detail.length > 160) detail = detail.slice(0, 160) + '…';
    if (!detail) detail = '请稍后重试';
    var result = speakNativeText(text, { toast: false });
    if (result.ok) notifyToast('云端语音合成失败：' + detail + '，已改用手机引擎', true);
    else if (result.missing) notifyToast('云端语音合成失败：' + detail + '，当前设备不支持手机引擎', true);
    else notifyToast('云端语音合成失败：' + detail + '，手机引擎朗读失败', true);
  }

  function speakTtsFromMessage(message, text) {
    var value = String(text == null ? '' : text);
    if (!trim(value)) {
      notifyToast('没有可朗读的文字', true);
      return false;
    }
    if (!ttsCloudConfigured()) return window.OhWhaleTTS.speak(value);
    ttsEnsureScope();
    var base = ttsMessageBase(message) || 't';
    var key = base + '|' + ttsTextHash(value);
    if (ttsCache[key]) {
      syncTtsBubbles();
      notifyToast('语音已生成，点击消息旁的小喇叭播放', false);
      return true;
    }
    if (ttsPending[key]) {
      notifyToast('正在合成语音，请稍候…', false);
      return false;
    }
    var epoch = ttsEpoch;
    var scope = ttsScope;
    ttsPending[key] = true;
    stopTtsPlayback();
    speakNativeStopQuietly();
    notifyToast('正在合成语音…', false);
    var request;
    try {
      request = synthesizeTts(value, { voice: 'default', format: 'audio/mpeg' });
    } catch (error) {
      delete ttsPending[key];
      handleTtsCloudFailure(value, error);
      return false;
    }
    request.then(function (blob) {
      if (epoch !== ttsEpoch || scope !== ttsScope || ttsSignatureNow() !== scope) return;
      delete ttsPending[key];
      try {
        storeTtsBlob(key, base, value, blob);
      } catch (error) {
        handleTtsCloudFailure(value, error);
        return;
      }
      syncTtsBubbles();
      notifyToast('语音已生成，点击消息旁的小喇叭播放', false);
    }, function (error) {
      if (epoch !== ttsEpoch || scope !== ttsScope || ttsSignatureNow() !== scope) return;
      delete ttsPending[key];
      handleTtsCloudFailure(value, error);
    });
    return true;
  }

  /* ------------------------------------------------------------------------
   * Theme plugin loader / selector (see docs/THEME_PLUGIN.md)
   * ---------------------------------------------------------------------- */

  function defaultThemeObject() {
    var chrome = defaultChromeForMode();
    var dark = isDarkColorScheme();
    return {
      id: 'default',
      name: '虎鲸 Orca',
      builtin: true,
      mode: dark ? 'dark' : 'light',
      description: '极地白昼 / 深海夜航 · 随系统明暗自动切换',
      source: 'server',
      cssUrl: '',
      jsUrl: '',
      previewUrl: '',
      vars: null,
      chrome: {
        statusBar: chrome.statusBar,
        coverBackground: chrome.coverBackground,
        coverAccent: chrome.coverAccent
      }
    };
  }

  function themeListSnapshot() {
    var out = [defaultThemeObject()];
    var indexById = { default: 0 };
    var items = state.theme.items || [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item || !item.id || item.id === 'default') continue;
      if (Object.prototype.hasOwnProperty.call(indexById, item.id)) continue;
      indexById[item.id] = out.length;
      out.push(item);
    }
    var order = state.theme.runtimeOrder || [];
    for (var j = 0; j < order.length; j++) {
      var rt = state.theme.runtime[order[j]];
      if (!rt || !rt.id || rt.id === 'default') continue;
      if (Object.prototype.hasOwnProperty.call(indexById, rt.id)) {
        out[indexById[rt.id]] = rt;
      } else {
        indexById[rt.id] = out.length;
        out.push(rt);
      }
    }
    return out;
  }

  function findThemeById(id) {
    var key = trim(id);
    if (!key) return null;
    var themes = themeListSnapshot();
    for (var i = 0; i < themes.length; i++) {
      if (themes[i] && themes[i].id === key) return themes[i];
    }
    return null;
  }

  function normalizeServerThemes(data) {
    var rawItems = data && Array.isArray(data.items) ? data.items : [];
    var items = [];
    var seen = {};
    for (var i = 0; i < rawItems.length; i++) {
      var raw = rawItems[i];
      if (!raw || typeof raw !== 'object' || !raw.id) continue;
      var id = trim(raw.id);
      if (!id || id === 'default' || seen[id]) continue;
      seen[id] = true;
      var cssUrl = raw.cssUrl ? String(raw.cssUrl) : '';
      if (!cssUrl && raw.css) {
        cssUrl = '/api/themes/' + encodeURIComponent(id) + '/' + encodeURIComponent(String(raw.css));
      }
      items.push({
        id: id,
        pluginId: String(raw.pluginId || id),
        name: String(raw.name || id),
        version: String(raw.version || ''),
        description: String(raw.description || ''),
        author: String(raw.author || ''),
        mode: raw.mode === 'dark' ? 'dark' : (raw.mode === 'light' ? 'light' : ''),
        builtin: !!raw.builtin,
        cssUrl: cssUrl,
        jsUrl: raw.jsUrl ? String(raw.jsUrl) : '',
        previewUrl: raw.previewUrl ? String(raw.previewUrl) : '',
        vars: raw.vars && typeof raw.vars === 'object' ? raw.vars : null,
        chrome: raw.chrome && typeof raw.chrome === 'object' ? raw.chrome : null,
        source: 'server'
      });
    }
    state.theme.items = items;
    state.theme.loaded = true;
    state.theme.fetchError = '';
    var active = data && data.active ? trim(data.active) : 'default';
    if (!active || active === 'default') active = 'default';
    else {
      var foundServer = false;
      for (var k = 0; k < items.length; k++) {
        if (items[k].id === active) foundServer = true;
      }
      if (!foundServer) active = 'default';
    }
    state.theme.serverActive = active;
  }

  function fetchThemeText(url) {
    return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (response) {
      if (!response || !response.ok) {
        throw new Error('读取主题文件失败（' + (response ? response.status : 'no response') + '）');
      }
      return response.text();
    });
  }

  function loadThemeCssText(theme) {
    if (!theme || theme.id === 'default') return Promise.resolve('');
    if (theme.source === 'runtime') {
      var css = typeof theme.css === 'string' ? theme.css : '';
      var trimmedCss = trim(css);
      if (!trimmedCss) return Promise.resolve('');
      if ((trimmedCss.charAt(0) === '/' || /^https?:\/\//i.test(trimmedCss) || /^data:/i.test(trimmedCss)) &&
          trimmedCss.indexOf('{') < 0 && !/\s/.test(trimmedCss)) {
        return fetchThemeText(trimmedCss);
      }
      return Promise.resolve(css);
    }
    if (!theme.cssUrl) return Promise.resolve('');
    return fetchThemeText(theme.cssUrl);
  }

  function loadThemeJsText(theme) {
    if (!theme || theme.id === 'default') return Promise.resolve('');
    if (theme.source === 'runtime') {
      if (typeof theme.js === 'function') return Promise.resolve(theme.js);
      if (typeof theme.js === 'string') {
        var trimmed = trim(theme.js);
        if (!trimmed) return Promise.resolve('');
        if ((trimmed.charAt(0) === '/' || /^https?:\/\//i.test(trimmed)) &&
            trimmed.indexOf('{') < 0 && !/\s/.test(trimmed)) {
          return fetchThemeText(trimmed).catch(function () { return ''; });
        }
        return Promise.resolve(theme.js);
      }
      return Promise.resolve('');
    }
    // 服务端主题的 theme.js 由 runThemeJs 以同源 <script src> 加载，
    // 这样在控制台 CSP（script-src 'self'）下也能执行；这里不再预取源码。
    return Promise.resolve('');
  }

  function runThemeJs(theme, jsValue) {
    if (!theme) return;
    var key = theme.id;
    if (state.theme.jsLoaded[key]) return;
    if (typeof jsValue === 'function') {
      state.theme.jsLoaded[key] = true;
      try { jsValue(theme); } catch (e) {
        try { console.warn('[OhWhaleTheme] theme js failed', e); } catch (e2) {}
      }
      return;
    }
    if (theme.source === 'server' && theme.jsUrl) {
      state.theme.jsLoaded[key] = true;
      try {
        var external = doc.createElement('script');
        external.type = 'text/javascript';
        external.src = theme.jsUrl;
        external.async = false;
        external.id = 'whale-theme-js-' + String(theme.id).replace(/[^a-zA-Z0-9_-]/g, '-');
        external.setAttribute('data-ohwhale-theme-js', theme.id);
        external.onerror = function () {
          state.theme.jsLoaded[key] = false;
          try { console.warn('[OhWhaleTheme] theme js load failed', theme.id); } catch (e0) {}
        };
        (doc.head || doc.documentElement || doc.body).appendChild(external);
      } catch (e1) {
        state.theme.jsLoaded[key] = false;
        try { console.warn('[OhWhaleTheme] theme js inject failed', e1); } catch (e2) {}
      }
      return;
    }
    if (!jsValue) return;
    state.theme.jsLoaded[key] = true;
    var code = String(jsValue);
    if (!trim(code)) {
      state.theme.jsLoaded[key] = false;
      return;
    }
    try {
      var script = doc.createElement('script');
      script.type = 'text/javascript';
      script.id = 'whale-theme-js-' + String(theme.id).replace(/[^a-zA-Z0-9_-]/g, '-');
      script.setAttribute('data-ohwhale-theme-js', theme.id);
      script.textContent = code;
      (doc.head || doc.documentElement || doc.body).appendChild(script);
    } catch (e3) {
      state.theme.jsLoaded[key] = false;
      try { console.warn('[OhWhaleTheme] theme js inject failed', e3); } catch (e4) {}
    }
  }

  function safeThemeColor(value, fallback) {
    var text = trim(value);
    if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(text)) return text;
    return fallback;
  }

  function applyThemeChrome(theme) {
    var chrome = theme && theme.chrome && typeof theme.chrome === 'object' ? theme.chrome : {};
    var fallback = defaultChromeForMode();
    var statusBar = safeThemeColor(chrome.statusBar, fallback.statusBar);
    var coverBackground = safeThemeColor(chrome.coverBackground, fallback.coverBackground);
    var coverAccent = safeThemeColor(chrome.coverAccent, fallback.coverAccent);
    callNative('setThemeChrome', [statusBar, coverBackground, coverAccent]);
  }

  function refreshDefaultThemePresentation() {
    if (state.theme.activeId === 'default') {
      var theme = defaultThemeObject();
      if (doc.documentElement) {
        if (theme.mode) doc.documentElement.setAttribute('data-ohwhale-mode', theme.mode);
        else doc.documentElement.removeAttribute('data-ohwhale-mode');
      }
      applyThemeChrome(theme);
      notifyThemeChange(theme);
    }
    updateThemeEntry();
    renderThemeList();
  }

  function watchColorScheme() {
    if (state.colorSchemeWatched) return;
    state.colorSchemeWatched = true;
    try {
      var mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
      if (!mq) return;
      var handler = function () { refreshDefaultThemePresentation(); };
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
      else if (typeof mq.addListener === 'function') mq.addListener(handler);
    } catch (e) {}
    try {
      if (window.MutationObserver && doc.documentElement) {
        var lastOrcaMode = doc.documentElement.getAttribute('data-ow-orca-mode');
        var modeObserver = new MutationObserver(function () {
          var nextOrcaMode = doc.documentElement.getAttribute('data-ow-orca-mode');
          if (nextOrcaMode === lastOrcaMode) return;
          lastOrcaMode = nextOrcaMode;
          refreshDefaultThemePresentation();
        });
        modeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-ow-orca-mode'] });
      }
    } catch (e2) {}
  }

  function notifyThemeChange(theme) {
    try {
      var evt;
      if (typeof CustomEvent === 'function') {
        evt = new CustomEvent('ohwhale:themechange', { detail: theme, bubbles: true });
      } else {
        evt = doc.createEvent('CustomEvent');
        evt.initCustomEvent('ohwhale:themechange', true, false, theme);
      }
      doc.dispatchEvent(evt);
    } catch (e) {}
    var listeners = (state.theme.listeners || []).slice();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](theme); } catch (e2) {}
    }
  }

  function commitTheme(theme, cssText, jsValue) {
    var root = doc.documentElement;
    var applied = state.theme.appliedVars || {};
    if (root) {
      for (var oldName in applied) {
        if (!Object.prototype.hasOwnProperty.call(applied, oldName)) continue;
        try { root.style.removeProperty(oldName); } catch (e0) {}
      }
    }
    state.theme.appliedVars = {};
    var style = $('whale-theme-style');
    if (!style) {
      style = doc.createElement('style');
      style.id = 'whale-theme-style';
      var host = doc.head || doc.documentElement;
      if (host) host.appendChild(style);
    } else if (style.parentNode) {
      style.parentNode.appendChild(style);
    }
    if (style) style.textContent = theme.id === 'default' ? '' : String(cssText || '');
    if (root) {
      root.setAttribute('data-ohwhale-theme', theme.id);
      if (theme.mode) root.setAttribute('data-ohwhale-mode', theme.mode);
      else root.removeAttribute('data-ohwhale-mode');
    }
    var vars = theme.vars && typeof theme.vars === 'object' ? theme.vars : null;
    if (vars && root) {
      for (var key in vars) {
        if (!Object.prototype.hasOwnProperty.call(vars, key)) continue;
        if (!/^--/.test(key)) continue;
        var value = vars[key];
        if (value == null || value === '') continue;
        try {
          root.style.setProperty(key, String(value));
          state.theme.appliedVars[key] = String(value);
        } catch (e1) {}
      }
    }
    var locals = state.theme.localVars || {};
    if (root) {
      for (var localName in locals) {
        if (!Object.prototype.hasOwnProperty.call(locals, localName)) continue;
        try { root.style.setProperty(localName, String(locals[localName])); } catch (e2) {}
      }
    }
    applyThemeChrome(theme);
    state.theme.activeId = theme.id;
    runThemeJs(theme, jsValue);
    updateThemeEntry();
    renderThemeList();
    notifyThemeChange(theme);
  }

  function activateTheme(id, options) {
    options = options || {};
    var theme = findThemeById(id);
    if (!theme) return Promise.reject(new Error('主题不存在'));
    var token = ++state.theme.applyToken;
    return Promise.all([loadThemeCssText(theme), loadThemeJsText(theme)]).then(function (parts) {
      if (token !== state.theme.applyToken) return theme;
      commitTheme(theme, parts[0], parts[1]);
      return theme;
    });
  }

  function fetchServerThemes() {
    return fetchJson('/api/themes').then(function (data) {
      normalizeServerThemes(data || {});
      return data || {};
    }, function (error) {
      state.theme.loaded = true;
      state.theme.fetchError = (error && error.message) || '读取主题列表失败';
      throw error;
    });
  }

  function refreshThemes() {
    if (state.theme.loading && state.theme.loadingPromise) return state.theme.loadingPromise;
    state.theme.loading = true;
    var promise = fetchServerThemes().then(function () {
      state.theme.loading = false;
      state.theme.loadingPromise = null;
      updateThemeEntry();
      renderThemeList();
      return themeListSnapshot();
    }, function (error) {
      state.theme.loading = false;
      state.theme.loadingPromise = null;
      updateThemeEntry();
      renderThemeList();
      throw error;
    });
    state.theme.loadingPromise = promise;
    return promise;
  }

  function finishThemeBoot() {
    if (state.themeBootDone) return;
    state.themeBootDone = true;
    if (state.themeBootTimer) {
      clearTimeout(state.themeBootTimer);
      state.themeBootTimer = null;
    }
    if (state.pageReadyWaiting) {
      state.pageReadyWaiting = false;
      markPageReady();
    }
  }

  function bootTheme() {
    if (state.themeBootStarted) return;
    state.themeBootStarted = true;
    watchColorScheme();
    state.themeBootTimer = setTimeout(function () {
      state.themeBootTimer = null;
      finishThemeBoot();
    }, THEME_BOOT_TIMEOUT);
    fetchServerThemes().then(function () {
      var active = state.theme.serverActive || 'default';
      if (active === 'default' || !findThemeById(active)) {
        return activateTheme('default', { boot: true });
      }
      return activateTheme(active, { boot: true }).catch(function () {
        state.theme.serverActive = 'default';
        return activateTheme('default', { boot: true });
      });
    }, function () {
      return activateTheme('default', { boot: true });
    }).then(function () {
      finishThemeBoot();
    }, function () {
      try { commitTheme(defaultThemeObject(), '', ''); } catch (e) {}
      finishThemeBoot();
    });
  }

  function applyThemeByApi(id) {
    var themeId = trim(id) || 'default';
    var theme = findThemeById(themeId);
    if (!theme) return Promise.reject(new Error('主题不存在'));
    if (theme.source === 'runtime') {
      return activateTheme(themeId, { persist: false });
    }
    return fetchJson('/api/theme', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: themeId })
    }).then(function (result) {
      var saved = result && result.active ? trim(result.active) : themeId;
      if (!saved || !findThemeById(saved)) saved = themeId;
      state.theme.serverActive = saved;
      return activateTheme(saved, { persist: true });
    });
  }

  function registerRuntimeTheme(theme) {
    if (!theme || typeof theme !== 'object') return function () {};
    var id = trim(theme.id);
    if (!id || id === 'default' || /[\\/\s?#]/.test(id)) return function () {};
    var item = {
      id: id,
      name: String(theme.name || theme.title || id),
      description: String(theme.description || ''),
      author: String(theme.author || ''),
      version: String(theme.version || ''),
      mode: theme.mode === 'dark' ? 'dark' : (theme.mode === 'light' ? 'light' : ''),
      css: theme.css == null ? '' : theme.css,
      vars: theme.vars && typeof theme.vars === 'object' ? theme.vars : null,
      js: theme.js == null ? '' : theme.js,
      preview: theme.preview ? String(theme.preview) : '',
      previewUrl: theme.previewUrl ? String(theme.previewUrl) : '',
      builtin: false,
      source: 'runtime'
    };
    if (!Object.prototype.hasOwnProperty.call(state.theme.runtime, id)) {
      state.theme.runtimeOrder.push(id);
    }
    state.theme.runtime[id] = item;
    renderThemeList();
    updateThemeEntry();
    return function () {
      if (state.theme.runtime[id] === item) unregisterRuntimeTheme(id);
    };
  }

  function unregisterRuntimeTheme(id) {
    var key = trim(id);
    if (!key || !Object.prototype.hasOwnProperty.call(state.theme.runtime, key)) return false;
    var wasActive = state.theme.activeId === key;
    delete state.theme.runtime[key];
    var next = [];
    for (var i = 0; i < state.theme.runtimeOrder.length; i++) {
      if (state.theme.runtimeOrder[i] !== key) next.push(state.theme.runtimeOrder[i]);
    }
    state.theme.runtimeOrder = next;
    if (wasActive) {
      var fallback = state.theme.serverActive && state.theme.serverActive !== key && findThemeById(state.theme.serverActive)
        ? state.theme.serverActive
        : 'default';
      activateTheme(fallback, { persist: false }).catch(function () {
        return activateTheme('default', { persist: false });
      });
    } else {
      renderThemeList();
      updateThemeEntry();
    }
    return true;
  }

  function setThemeVar(name, value) {
    var key = String(name == null ? '' : name);
    if (!/^--/.test(key)) return function () {};
    var root = doc.documentElement;
    var previous = Object.prototype.hasOwnProperty.call(state.theme.localVars, key) ? state.theme.localVars[key] : null;
    if (value == null || value === '') {
      delete state.theme.localVars[key];
      if (root) {
        if (Object.prototype.hasOwnProperty.call(state.theme.appliedVars, key)) {
          try { root.style.setProperty(key, String(state.theme.appliedVars[key])); } catch (e) {}
        } else {
          try { root.style.removeProperty(key); } catch (e2) {}
        }
      }
    } else {
      state.theme.localVars[key] = String(value);
      if (root) {
        try { root.style.setProperty(key, String(value)); } catch (e3) {}
      }
    }
    return function () {
      if (previous == null) {
        delete state.theme.localVars[key];
        if (root) {
          if (Object.prototype.hasOwnProperty.call(state.theme.appliedVars, key)) {
            try { root.style.setProperty(key, String(state.theme.appliedVars[key])); } catch (e4) {}
          } else {
            try { root.style.removeProperty(key); } catch (e5) {}
          }
        }
      } else {
        state.theme.localVars[key] = previous;
        if (root) {
          try { root.style.setProperty(key, String(previous)); } catch (e6) {}
        }
      }
    };
  }

  function clearLocalTheme() {
    var root = doc.documentElement;
    var locals = state.theme.localVars || {};
    for (var name in locals) {
      if (!Object.prototype.hasOwnProperty.call(locals, name)) continue;
      if (root) {
        if (Object.prototype.hasOwnProperty.call(state.theme.appliedVars, name)) {
          try { root.style.setProperty(name, String(state.theme.appliedVars[name])); } catch (e) {}
        } else {
          try { root.style.removeProperty(name); } catch (e2) {}
        }
      }
    }
    state.theme.localVars = {};
    var activeWasRuntime = !!state.theme.runtime[state.theme.activeId];
    var ids = state.theme.runtimeOrder.slice();
    for (var i = 0; i < ids.length; i++) delete state.theme.runtime[ids[i]];
    state.theme.runtimeOrder = [];
    if (activeWasRuntime) {
      var fallback = state.theme.serverActive && state.theme.serverActive !== 'default' && findThemeById(state.theme.serverActive)
        ? state.theme.serverActive
        : 'default';
      activateTheme(fallback, { persist: false }).catch(function () {
        return activateTheme('default', { persist: false });
      });
    } else {
      renderThemeList();
      updateThemeEntry();
    }
  }

  function updateThemeEntry() {
    var sub = state.refs.sideThemeSub;
    if (!sub) return;
    var activeId = state.theme.activeId || 'default';
    var theme = findThemeById(activeId) || defaultThemeObject();
    sub.textContent = theme.name || '虎鲸 Orca';
  }

  function renderThemeList() {
    var list = state.refs.themeList;
    if (!list) return;
    var activeId = state.theme.activeId || 'default';
    var themes = themeListSnapshot();
    list.innerHTML = '';
    for (var i = 0; i < themes.length; i++) {
      var theme = themes[i];
      if (!theme || !theme.id) continue;
      var row = doc.createElement('button');
      row.type = 'button';
      row.className = 'ow-theme-option' + (theme.id === activeId ? ' is-active' : '');
      row.setAttribute('data-ow-theme', theme.id);
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-pressed', theme.id === activeId ? 'true' : 'false');
      row.setAttribute('aria-label', '使用主题 ' + (theme.name || theme.id));
      var preview = doc.createElement('span');
      preview.className = 'ow-theme-preview';
      var previewUrl = theme.previewUrl || theme.preview || '';
      if (previewUrl) {
        var img = doc.createElement('img');
        img.src = previewUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = function () {
          if (this && this.parentNode) this.parentNode.removeChild(this);
        };
        preview.appendChild(img);
      } else {
        preview.innerHTML = ico(theme.mode === 'dark' ? 'spark' : 'palette');
      }
      row.appendChild(preview);
      var text = doc.createElement('span');
      text.className = 'ow-theme-text';
      var titleLine = doc.createElement('span');
      titleLine.className = 'ow-theme-name-line';
      var nameEl = doc.createElement('strong');
      nameEl.className = 'ow-theme-name';
      nameEl.textContent = theme.name || theme.id;
      titleLine.appendChild(nameEl);
      if (theme.id === 'default' || theme.builtin) {
        var builtinBadge = doc.createElement('em');
        builtinBadge.className = 'ow-theme-badge is-builtin';
        builtinBadge.textContent = '默认';
        titleLine.appendChild(builtinBadge);
      }
      if (theme.mode === 'dark' || theme.mode === 'light') {
        var modeBadge = doc.createElement('em');
        modeBadge.className = 'ow-theme-badge is-' + theme.mode;
        modeBadge.textContent = theme.mode === 'dark' ? '深色' : '浅色';
        titleLine.appendChild(modeBadge);
      }
      text.appendChild(titleLine);
      var desc = doc.createElement('small');
      desc.className = 'ow-theme-desc';
      desc.textContent = theme.description || (theme.id === 'default' ? '极地白昼 / 深海夜航 · 随系统明暗自动切换' : '');
      text.appendChild(desc);
      row.appendChild(text);
      var check = doc.createElement('span');
      check.className = 'ow-theme-check';
      check.innerHTML = ico('check');
      row.appendChild(check);
      list.appendChild(row);
    }
    if (state.refs.themeHint) {
      if (state.theme.fetchError) {
        state.refs.themeHint.textContent = '主题列表暂时无法刷新：' + state.theme.fetchError + '（仍可使用已加载主题）';
      } else if (themes.length <= 1) {
        state.refs.themeHint.textContent = '还没有发现主题插件。点击下方「添加主题」安装主题插件 ZIP，或把插件放进 plugins/ 后刷新。';
      } else {
        state.refs.themeHint.textContent = '选择主题后会立即生效并保存；点击「添加主题」可安装新的主题插件 ZIP。';
      }
    }
  }

  function openThemePanel() {
    if (state.switchingId) return;
    if (!state.root || !doc.body || !doc.body.contains(state.root)) {
      try { ensureRoot(); bindGlobalOnce(); } catch (e) {}
    }
    closeSheet();
    closeMenu();
    closeAccountPanel();
    closePluginsPanel();
    closeProfile();
    pressCancel();
    var r = state.refs;
    if (!r.themePanel || !r.themeBackdrop) return;
    state.themePanelOpen = true;
    if (doc.body) doc.body.classList.add('ow-theme-open');
    r.themeBackdrop.hidden = false;
    r.themePanel.hidden = false;
    renderThemeList();
    updateThemeEntry();
    focusElement(r.themeClose);
    refreshThemePanel(true);
  }

  function closeThemePanel() {
    state.themePanelOpen = false;
    if (doc.body) doc.body.classList.remove('ow-theme-open');
    if (state.refs.themePanel) state.refs.themePanel.hidden = true;
    if (state.refs.themeBackdrop) state.refs.themeBackdrop.hidden = true;
  }

  function refreshThemePanel(silent) {
    var btn = state.refs.themeRefresh;
    if (btn) {
      btn.classList.add('is-spinning');
      btn.setAttribute('aria-busy', 'true');
    }
    return refreshThemes().then(function () {}, function (error) {
      if (!silent) {
        notifyToast('刷新主题失败：' + ((error && error.message) || '请稍后重试'), true);
      }
    }).then(function () {
      if (btn) {
        btn.classList.remove('is-spinning');
        btn.removeAttribute('aria-busy');
      }
      renderThemeList();
      updateThemeEntry();
    });
  }

  function selectThemeFromPanel(id) {
    var theme = findThemeById(id);
    if (!theme) {
      notifyToast('主题不存在', true);
      return;
    }
    if (state.theme.applying) return;
    state.theme.applying = true;
    var rows = state.refs.themeList ? state.refs.themeList.querySelectorAll('[data-ow-theme]') : [];
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.toggle('is-busy', rows[i].getAttribute('data-ow-theme') === id);
    }
    var applyFn = window.OhWhaleTheme && typeof window.OhWhaleTheme.apply === 'function'
      ? window.OhWhaleTheme.apply
      : applyThemeByApi;
    applyFn.call(window.OhWhaleTheme, id).then(function (applied) {
      state.theme.applying = false;
      for (var j = 0; j < rows.length; j++) rows[j].classList.remove('is-busy');
      renderThemeList();
      updateThemeEntry();
      notifyToast('已切换到 ' + ((applied && applied.name) || theme.name || id), false);
    }, function (error) {
      state.theme.applying = false;
      for (var k = 0; k < rows.length; k++) rows[k].classList.remove('is-busy');
      renderThemeList();
      notifyToast('切换主题失败：' + ((error && error.message) || '请稍后重试'), true);
    });
  }

  function createThemeApi() {
    return {
      version: 1,
      list: function () { return themeListSnapshot(); },
      active: function () { return state.theme.activeId || 'default'; },
      refresh: function () { return refreshThemes(); },
      apply: function (id) { return applyThemeByApi(id); },
      getTheme: function (id) { return findThemeById(id); },
      register: function (theme) { return registerRuntimeTheme(theme); },
      unregister: function (id) { return unregisterRuntimeTheme(id); },
      setVar: function (name, value) { return setThemeVar(name, value); },
      clearLocal: function () { clearLocalTheme(); },
      onChange: function (fn) {
        if (typeof fn !== 'function') return function () {};
        state.theme.listeners.push(fn);
        return function () {
          var index = state.theme.listeners.indexOf(fn);
          if (index >= 0) state.theme.listeners.splice(index, 1);
        };
      }
    };
  }

  window.OhWhale = {
    version: VERSION,
    refresh: function () {
      if (state.booted && !state.loading) loadPersonas(true);
    },
    openPersonas: function () {
      if (state.booted) openPicker();
    },
    openMenu: openMenu,
    closeMenu: closeMenu,
    openProfile: openProfile,
    closeProfile: closeProfile,
    openAccount: openAccountPanel,
    closeAccount: closeAccountPanel,
    openPlugins: openPluginsPanel,
    closePlugins: closePluginsPanel,
    refreshAccount: function () {
      state.ds.ensureSig = '';
      state.ds.ensureFailed = false;
      return refreshAccountStatus({ force: true });
    },
    ensureDeepSeekAccountModel: function () {
      return ensureDeepSeekAccountModel(state.ds.status);
    },
    onNativeEvent: handleNativeEvent,
    openConsole: function (page) {
      var target = String(page || 'overview').replace(/^#/, '');
      location.hash = '#' + target;
    },
    setMinimal: function (on) {
      return setMinimalPlugin(!!on, true);
    },
    isMinimal: function () {
      return state.minimalActive;
    },
    registerTextToImage: function (handler) {
      return registerTextToImageHandler(handler);
    },
    requestTextToImage: function (text, context) {
      return requestTextToImage(text, context);
    },
    handleBack: handleBack,
    switchPersona: switchPersona
  };
  window.OhWhaleTTS = {
    endpoint: TTS_ENDPOINT,
    provider: 'cloud',
    ready: true,
    synthesize: synthesizeTts,
    speakMessage: function (message, text) {
      var value = text == null ? (message ? extractMessageText(message) : '') : text;
      return speakTtsFromMessage(message, value);
    },
    speak: function (text) {
      var value = String(text == null ? '' : text);
      if (!trim(value)) {
        notifyToast('没有可朗读的文字', true);
        return false;
      }
      stopTtsPlayback();
      var result = speakNativeText(value);
      return !!(result && result.ok);
    },
    stop: function () {
      stopTtsPlayback();
      var native = window.OhWhaleNative;
      if (!native || typeof native.stopSpeaking !== 'function') return false;
      try {
        native.stopSpeaking();
        return true;
      } catch (e) {
        return false;
      }
    },
    togglePlayback: toggleTtsPlayback
  };
  window.OhWhaleTheme = createThemeApi();
  installComposerApis();
  window.__ohWhaleController = { remount: remount };

  mount();

  function mount() {
    applyComposerChipsUI();
    updateExtensionPageClass();
    ensureLoops();
    bootTheme();
    // DOMContentLoaded may already have fired by the time the WebView injects.
    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', function () {
        remount();
      });
    }
    tryBoot();
  }

  function ensureLoops() {
    if (window.__ohWhaleLoops) return;
    window.__ohWhaleLoops = true;
    setInterval(function () {
      try {
        tryBoot();
      } catch (e) {}
    }, 420);
    setInterval(function () {
      try {
        if (state.booted) refreshMinimalPluginOnReturn();
      } catch (e) {}
    }, 15000);
  }
})();
