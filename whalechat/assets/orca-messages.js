/*
 * 虎鲸 Orca · Orca Glass — message experience layer.
 *
 * Loaded after qq.js/qq.css. It only touches the default Orca theme:
 *   - consecutive messages are grouped across the assistant/user roles
 *   - the sender name is rendered with a .bubble::before pseudo element
 *   - new messages get a staggered cascade-in class
 *   - ||spoiler|| and @mentions are enhanced inside message bubbles
 *
 * Message data, textContent, copy/long-press actions, TTS and text-to-image
 * stay untouched: sender names live in pseudo elements and spoilers keep
 * their original text node inside the span.
 */
(function () {
  'use strict';

  if (window.__owOrcaMessages && typeof window.__owOrcaMessages.refresh === 'function') {
    try { window.__owOrcaMessages.refresh(); } catch (e0) {}
    return;
  }

  var VERSION = '1.0.3';
  var STYLE_ID = 'whale-orca-messages-style';
  var THEME_ATTR = 'data-ohwhale-theme';
  var DEFAULT_THEME = 'default';
  var CASCADE = 'ow-orca-cascade';
  var CASCADE_SETTLED = 'ow-orca-cascade-settled';
  var GROUP_FIRST = 'ow-orca-group-first';
  var GROUP_NEXT = 'ow-orca-group-next';
  var GROUP_LAST = 'ow-orca-group-last';
  var SPOILER = 'ow-spoiler';
  var REVEALED = 'is-revealed';
  var MENTION = 'ow-mention';
  var MENTION_ALL = 'ow-mention-all';

  var doc = document;
  var win = window;

  var state = {
    box: null,
    msgObserver: null,
    domObserver: null,
    themeObserver: null,
    eventsBound: false,
    scheduled: false,
    rafId: 0,
    dirtyBubbles: [],
    dirtyAll: true,
    seenKeys: {},
    batchIndex: 0,
    hydrate: true,
    lastActive: false
  };

  // 同时入场的气泡最多错开 3 档，避免 fill-mode:both 下长延迟停在 opacity:0。
  var CASCADE_MAX_INDEX = 3;

  /* ---------------------------------------------------------------------
   * Small helpers (kept ES5-style like qq.js: Android WebView friendly)
   * ------------------------------------------------------------------- */

  function trim(text) {
    return String(text == null ? '' : text).replace(/^\s+|\s+$/g, '');
  }

  function isActive() {
    var root = doc.documentElement;
    if (!root || !root.getAttribute) return false;
    return root.getAttribute(THEME_ATTR) === DEFAULT_THEME;
  }

  function closest(node, selector) {
    var el = node && node.nodeType === 3 ? node.parentNode : node;
    while (el && el.nodeType === 1) {
      if (el.matches) {
        if (el.matches(selector)) return el;
      } else if (el.msMatchesSelector) {
        if (el.msMatchesSelector(selector)) return el;
      }
      el = el.parentNode;
    }
    return null;
  }

  function closestBubble(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentNode;
    while (el && el.nodeType === 1) {
      if (el.classList && el.classList.contains('bubble')) return el;
      el = el.parentNode;
    }
    return null;
  }

  function findBox() {
    return doc.getElementById ? doc.getElementById('messages') : null;
  }

  /* ---------------------------------------------------------------------
   * Injected CSS. Everything visual is scoped to the default Orca theme.
   * ------------------------------------------------------------------- */

  var STYLE_TEXT = [
    '/* 虎鲸 Orca · message experience (injected by orca-messages.js) */',
    'html[data-ohwhale-theme="default"] {',
    '  --ow-orca-mention-bg: rgba(12, 111, 140, .09);',
    '  --ow-orca-mention-line: rgba(12, 111, 140, .15);',
    '  --ow-orca-warm: #ac6524;',
    '  --ow-orca-warm-bg: rgba(224, 154, 74, .14);',
    '  --ow-orca-warm-line: rgba(224, 154, 74, .22);',
    '  --ow-orca-user-mention: #e0faff;',
    '  --ow-orca-user-mention-bg: rgba(185, 249, 255, .16);',
    '  --ow-orca-user-mention-line: rgba(185, 249, 255, .28);',
    '  --ow-orca-user-warm: #ffe2b8;',
    '  --ow-orca-user-warm-bg: rgba(255, 201, 134, .16);',
    '  --ow-orca-user-warm-line: rgba(255, 201, 134, .28);',
    '  --ow-orca-spoiler-from: #07161f;',
    '  --ow-orca-spoiler-to: #030b11;',
    '  --ow-orca-spoiler-line: rgba(255, 255, 255, .09);',
    '  --ow-orca-spoiler-hint: rgba(226, 247, 255, .66);',
    '}',
    '@media (prefers-color-scheme: dark) {',
    '  html[data-ohwhale-theme="default"]:not([data-ow-orca-mode="day"]):not([data-ow-orca-mode="polar"]):not([data-ow-orca-mode="light"]) {',
    '    --ow-orca-mention-bg: rgba(139, 226, 248, .12);',
    '    --ow-orca-mention-line: rgba(139, 226, 248, .20);',
    '    --ow-orca-warm: #ffca90;',
    '    --ow-orca-warm-bg: rgba(242, 186, 125, .12);',
    '    --ow-orca-warm-line: rgba(242, 186, 125, .22);',
    '  }',
    '}',
    'html[data-ohwhale-theme="default"][data-ow-orca-mode="night"] {',
    '  --ow-orca-mention-bg: rgba(139, 226, 248, .12);',
    '  --ow-orca-mention-line: rgba(139, 226, 248, .20);',
    '  --ow-orca-warm: #ffca90;',
    '  --ow-orca-warm-bg: rgba(242, 186, 125, .12);',
    '  --ow-orca-warm-line: rgba(242, 186, 125, .22);',
    '}',
    '',
    '/* Grouping: only the first avatar of a run stays visible. */',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.ow-orca-group-first:not(.ow-orca-group-last),',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.ow-orca-group-next:not(.ow-orca-group-last) {',
    '  margin-bottom: 5px !important;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.ow-orca-group-next > .mini-avatar {',
    '  visibility: hidden !important;',
    '  opacity: 0 !important;',
    '  pointer-events: none !important;',
    '}',
    '',
    '/* Sender name inside the bubble, via a pseudo element (never in textContent). */',
    '/* Hidden by default; Orca appearance settings opt in via data attributes. */',
    'html[data-ohwhale-theme="default"]:not([data-ow-orca-show-thinking="on"]) body.qq-mode .chat-reasoning {',
    '  display: none !important;',
    '}',
    'html[data-ohwhale-theme="default"][data-ow-orca-show-names="on"] body.qq-mode .message .bubble[data-ow-sender-label]::before {',
    '  content: attr(data-ow-sender-label);',
    '  display: block;',
    '  margin: -1px 0 5px;',
    '  font-family: var(--ow-font, inherit);',
    '  font-size: 11px;',
    '  line-height: 1.35;',
    '  font-weight: 700;',
    '  letter-spacing: .04em;',
    '  color: var(--ow-tertiary, #6b58b6);',
    '  opacity: .86;',
    '  white-space: nowrap;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '  pointer-events: none;',
    '  -webkit-user-select: none;',
    '  user-select: none;',
    '}',
    'html[data-ohwhale-theme="default"][data-ow-orca-show-names="on"] body.qq-mode .message.user .bubble[data-ow-sender-label]::before {',
    '  color: var(--ow-bubble-me-soft, rgba(255, 255, 255, .74));',
    '  text-align: right;',
    '  opacity: .82;',
    '}',
    'html[data-ohwhale-theme="default"][data-ow-orca-show-names="on"] body.qq-mode .message.ow-orca-group-next .bubble[data-ow-sender-label]::before {',
    '  content: none;',
    '}',
    '',
    '/* Staggered cascade-in for newly observed messages. */',
    '@keyframes owOrcaMsgIn {',
    '  from { opacity: 0; transform: translateY(10px) scale(.985); }',
    '  to { opacity: 1; transform: translateY(0) scale(1); }',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.ow-orca-cascade {',
    '  animation: owOrcaMsgIn .5s cubic-bezier(.18,.82,.22,1) both;',
    '  animation-delay: calc(var(--ow-orca-i, 0) * 65ms);',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.ow-orca-cascade.ow-orca-cascade-settled {',
    '  animation: none !important;',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  html[data-ohwhale-theme="default"] body.qq-mode .message.ow-orca-cascade {',
    '    animation: none !important;',
    '  }',
    '}',
    '',
    '/* Mentions: ice cyan by default, warm orange for @全体成员. */',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-mention {',
    '  display: inline;',
    '  padding: 0 .28em;',
    '  border-radius: .42em;',
    '  border: 1px solid var(--ow-orca-mention-line, rgba(12, 111, 140, .15));',
    '  background: var(--ow-orca-mention-bg, rgba(12, 111, 140, .09));',
    '  color: var(--ow-blue, #0c6f8c);',
    '  font-weight: 700;',
    '  white-space: nowrap;',
    '  -webkit-box-decoration-break: clone;',
    '  box-decoration-break: clone;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-mention.ow-mention-all {',
    '  border-color: var(--ow-orca-warm-line, rgba(224, 154, 74, .22));',
    '  background: var(--ow-orca-warm-bg, rgba(224, 154, 74, .14));',
    '  color: var(--ow-orca-warm, #ac6524);',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.user .bubble .ow-mention {',
    '  border-color: var(--ow-orca-user-mention-line, rgba(185, 249, 255, .28));',
    '  background: var(--ow-orca-user-mention-bg, rgba(185, 249, 255, .16));',
    '  color: var(--ow-orca-user-mention, #e0faff);',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message.user .bubble .ow-mention.ow-mention-all {',
    '  border-color: var(--ow-orca-user-warm-line, rgba(255, 201, 134, .28));',
    '  background: var(--ow-orca-user-warm-bg, rgba(255, 201, 134, .16));',
    '  color: var(--ow-orca-user-warm, #ffe2b8);',
    '}',
    '',
    '/* Spoilers: dark bar + "点击揭示" hint until toggled. Original text stays in the DOM. */',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-spoiler {',
    '  position: relative;',
    '  display: inline-block;',
    '  max-width: 100%;',
    '  margin: 0 .06em;',
    '  padding: 0 .72em;',
    '  vertical-align: baseline;',
    '  overflow: hidden;',
    '  white-space: nowrap;',
    '  border-radius: 8px;',
    '  border: 1px solid var(--ow-orca-spoiler-line, rgba(255, 255, 255, .09));',
    '  background: linear-gradient(180deg, var(--ow-orca-spoiler-from, #07161f), var(--ow-orca-spoiler-to, #030b11));',
    '  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .07), 0 5px 14px rgba(0, 0, 0, .22);',
    '  color: transparent !important;',
    '  -webkit-text-fill-color: transparent;',
    '  text-shadow: none !important;',
    '  cursor: pointer;',
    '  -webkit-user-select: none;',
    '  user-select: none;',
    '  -webkit-touch-callout: none;',
    '  -webkit-tap-highlight-color: transparent;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-spoiler::after {',
    '  content: "点击揭示";',
    '  position: absolute;',
    '  top: 0;',
    '  right: 0;',
    '  bottom: 0;',
    '  left: 0;',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  color: var(--ow-orca-spoiler-hint, rgba(226, 247, 255, .66));',
    '  -webkit-text-fill-color: var(--ow-orca-spoiler-hint, rgba(226, 247, 255, .66));',
    '  font-size: 10px;',
    '  font-weight: 600;',
    '  line-height: 1;',
    '  letter-spacing: .02em;',
    '  white-space: nowrap;',
    '  pointer-events: none;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-spoiler:focus-visible {',
    '  outline: 2px solid var(--ow-blue, #0c6f8c);',
    '  outline-offset: 2px;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-spoiler.is-revealed {',
    '  overflow: visible;',
    '  margin: 0;',
    '  padding: 0;',
    '  border-color: transparent;',
    '  background: transparent;',
    '  box-shadow: none;',
    '  color: inherit !important;',
    '  -webkit-text-fill-color: currentColor;',
    '  white-space: normal;',
    '  cursor: pointer;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-spoiler.is-revealed::after {',
    '  content: none;',
    '}',
    'html[data-ohwhale-theme="default"] body.qq-mode .message .bubble .ow-spoiler.is-revealed::selection {',
    '  color: inherit;',
    '}'
  ].join('\n');

  function ensureStyle() {
    var host = doc.head || doc.documentElement;
    if (!host) return;
    var style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      style.type = 'text/css';
      host.appendChild(style);
    }
    if (style.textContent !== STYLE_TEXT) style.textContent = STYLE_TEXT;
  }

  /* ---------------------------------------------------------------------
   * Persona name
   * ------------------------------------------------------------------- */

  function currentPersonaName() {
    var heading = doc.querySelector('.chat-header h3');
    var name = heading ? trim(heading.textContent) : '';
    if (!name) {
      var skin = doc.getElementById('ow-chat-name');
      name = skin ? trim(skin.textContent) : '';
    }
    if (!name) name = '鲸鲸';
    if (name.length > 32) name = name.slice(0, 32);
    return name;
  }

  /* ---------------------------------------------------------------------
   * Grouping + sender labels
   * ------------------------------------------------------------------- */

  function messageSender(message) {
    if (!message || !message.classList) return '';
    if (message.classList.contains('error')) return '';
    if (message.getAttribute('data-thinking') === '1') return '';
    return message.classList.contains('user') ? 'user' : 'assistant';
  }

  function setAttributeIfChanged(el, name, value) {
    if (!el) return;
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  function processGroups(box, personaName) {
    var messages = box.querySelectorAll('.message');
    var prevSender = '';
    var groupLast = null;

    function closeGroup() {
      if (groupLast) groupLast.classList.add(GROUP_LAST);
      groupLast = null;
    }

    for (var i = 0; i < messages.length; i++) {
      var message = messages[i];
      var sender = messageSender(message);

      if (!sender) {
        // A thinking row is transient: ignore it so the reply on either side
        // of it still belongs to the surrounding run. An error row separates
        // runs and keeps its own styling untouched.
        if (message.classList.contains('error')) {
          closeGroup();
          prevSender = '';
        }
        continue;
      }

      var bubble = message.querySelector('.bubble');
      if (!bubble) {
        closeGroup();
        prevSender = '';
        continue;
      }

      message.setAttribute('data-ow-orca-msg', '1');
      message.setAttribute('data-ow-sender', sender);

      if (sender !== prevSender) {
        closeGroup();
        message.classList.remove(GROUP_NEXT, GROUP_LAST);
        message.classList.add(GROUP_FIRST);
        prevSender = sender;
      } else {
        if (groupLast) groupLast.classList.remove(GROUP_LAST);
        message.classList.remove(GROUP_FIRST, GROUP_LAST);
        message.classList.add(GROUP_NEXT);
      }
      groupLast = message;

      var label = sender === 'user' ? '你' : personaName + ' · DEEPSEEK';
      setAttributeIfChanged(bubble, 'data-ow-sender-label', label);
    }

    closeGroup();
  }

  /* ---------------------------------------------------------------------
   * Cascade state
   * ------------------------------------------------------------------- */

  function messageKey(message, index) {
    var detail = message.getAttribute('data-detail-key');
    if (detail) return 'd:' + detail;
    var mid = message.getAttribute('data-mid');
    if (mid) {
      var session = '';
      try {
        session = win.localStorage ? (win.localStorage.getItem('whaleSession') || '') : '';
      } catch (e) {}
      return 'm:' + session + ':' + mid;
    }
    // 没有稳定键的节点不要拿 text/index 当身份：文本一流式增长就会变成
    // "新消息"而重播动画。调用方会对无键节点直接 settled。
    return '';
  }

  function settleMessage(message, key) {
    if (!message || !message.classList) return;
    message.classList.add(CASCADE, CASCADE_SETTLED);
    message.__owOrcaCascadeOwned = true;
    if (key) state.seenKeys[key] = true;
  }

  function animateMessage(message, key) {
    if (!message || !message.classList) return;
    message.classList.add(CASCADE);
    message.__owOrcaCascadeOwned = true;
    if (message.style && typeof message.style.setProperty === 'function') {
      message.style.setProperty('--ow-orca-i', String(Math.min(state.batchIndex, CASCADE_MAX_INDEX)));
    }
    if (state.batchIndex <= CASCADE_MAX_INDEX) state.batchIndex += 1;
    if (key) state.seenKeys[key] = true;
  }

  function settleAllMessages(box) {
    var messages = box.querySelectorAll('.message');
    for (var i = 0; i < messages.length; i++) {
      var message = messages[i];
      if (!messageSender(message)) continue;
      settleMessage(message, messageKey(message, i));
    }
  }

  function processCascade(list, index) {
    var message = list ? list[index] : null;
    if (!message || !message.classList) return;
    if (!messageSender(message)) return;

    var key = messageKey(message, index);
    var seen = key ? !!state.seenKeys[key] : false;
    var owned = !!message.__owOrcaCascadeOwned;

    if (message.classList.contains(CASCADE)) {
      if (key) state.seenKeys[key] = true;
      // 渲染器/分片器抛出的克隆会复制 class 但不复制 JS 属性。它已经不是一个
      // 可安全播放的"首次入场"，直接定稿，避免克隆后重播 0% 动画。
      if (!owned) message.classList.add(CASCADE_SETTLED);
      message.__owOrcaCascadeOwned = true;
      return;
    }

    if (!key || seen) {
      settleMessage(message, key);
      return;
    }

    animateMessage(message, key);
  }

  /* ---------------------------------------------------------------------
   * Markdown extras: spoilers and mentions
   * ------------------------------------------------------------------- */

  var SKIP_TAGS = {
    PRE: true,
    CODE: true,
    SCRIPT: true,
    STYLE: true,
    BUTTON: true,
    TEXTAREA: true,
    SELECT: true,
    OPTION: true,
    A: true,
    SVG: true,
    MATH: true,
    CANVAS: true
  };

  function isSkippedText(node) {
    var el = node && node.nodeType === 3 ? node.parentNode : node;
    while (el && el.nodeType === 1) {
      if (SKIP_TAGS[el.nodeName]) return true;
      if (el.classList && (el.classList.contains(SPOILER) || el.classList.contains(MENTION))) return true;
      if (el.classList && el.classList.contains('bubble')) break;
      el = el.parentNode;
    }
    return false;
  }

  function collectTextNodes(bubble) {
    var nodes = [];
    if (!bubble) return nodes;
    if (doc.createTreeWalker) {
      var walker = doc.createTreeWalker(bubble, 4, null, false);
      var node = walker.nextNode();
      while (node) {
        if (node.nodeValue && !isSkippedText(node)) nodes.push(node);
        node = walker.nextNode();
      }
      return nodes;
    }
    collectTextNodesWalk(bubble, nodes);
    return nodes;
  }

  function collectTextNodesWalk(el, nodes) {
    var child = el.firstChild;
    while (child) {
      if (child.nodeType === 3) {
        if (child.nodeValue && !isSkippedText(child)) nodes.push(child);
      } else if (child.nodeType === 1) {
        if (!SKIP_TAGS[child.nodeName] &&
            !(child.classList && (child.classList.contains(SPOILER) || child.classList.contains(MENTION)))) {
          collectTextNodesWalk(child, nodes);
        }
      }
      child = child.nextSibling;
    }
  }

  function createSpoiler(text) {
    var span = doc.createElement('span');
    span.className = SPOILER;
    span.setAttribute('role', 'button');
    span.setAttribute('tabindex', '0');
    span.setAttribute('aria-label', '点击揭示剧透');
    span.setAttribute('aria-pressed', 'false');
    span.appendChild(doc.createTextNode(text));
    return span;
  }

  var SPOILER_RE = /\|\|([\s\S]+?)\|\|/g;

  function splitSpoilers(text) {
    SPOILER_RE.lastIndex = 0;
    var match;
    var matched = false;
    var last = 0;
    var frag = null;
    while ((match = SPOILER_RE.exec(text))) {
      if (!matched) {
        frag = doc.createDocumentFragment();
        matched = true;
      }
      if (match.index > last) frag.appendChild(doc.createTextNode(text.slice(last, match.index)));
      frag.appendChild(createSpoiler(match[1]));
      last = SPOILER_RE.lastIndex;
    }
    if (!matched) return null;
    if (last < text.length) frag.appendChild(doc.createTextNode(text.slice(last)));
    return frag;
  }

  var MENTION_RE = /@[\p{L}_][\p{L}\p{N}_-]*/gu;

  function splitMentions(text) {
    MENTION_RE.lastIndex = 0;
    var match;
    var matched = false;
    var last = 0;
    var frag = null;
    while ((match = MENTION_RE.exec(text))) {
      var start = match.index;
      // Do not turn the domain part of user@example.com into a mention.
      if (start > 0 && /[A-Za-z0-9._%+-]/.test(text.charAt(start - 1))) continue;
      if (!matched) {
        frag = doc.createDocumentFragment();
        matched = true;
      }
      if (start > last) frag.appendChild(doc.createTextNode(text.slice(last, start)));
      var span = doc.createElement('span');
      span.className = MENTION + (match[0] === '@全体成员' ? ' ' + MENTION_ALL : '');
      span.appendChild(doc.createTextNode(match[0]));
      frag.appendChild(span);
      last = MENTION_RE.lastIndex;
    }
    if (!matched) return null;
    if (last < text.length) frag.appendChild(doc.createTextNode(text.slice(last)));
    return frag;
  }

  function replaceTextNode(node, frag) {
    if (!node || !node.parentNode || !frag) return;
    node.parentNode.replaceChild(frag, node);
  }

  function processBubble(bubble) {
    if (!bubble || !bubble.parentNode) return;
    var message = closest(bubble, '.message');
    if (!message || !messageSender(message)) return;

    var nodes = collectTextNodes(bubble);
    var i;
    for (i = 0; i < nodes.length; i++) {
      var text = nodes[i].nodeValue || '';
      if (text.indexOf('||') === -1) continue;
      replaceTextNode(nodes[i], splitSpoilers(text));
    }

    // Mentions run after spoilers; text inside .ow-spoiler is skipped by
    // isSkippedText, so spoiler content keeps its literal text.
    nodes = collectTextNodes(bubble);
    for (i = 0; i < nodes.length; i++) {
      var text2 = nodes[i].nodeValue || '';
      if (text2.indexOf('@') === -1) continue;
      replaceTextNode(nodes[i], splitMentions(text2));
    }
  }

  /* ---------------------------------------------------------------------
   * Dirty tracking + processing
   * ------------------------------------------------------------------- */

  function markBubbleDirty(bubble) {
    if (!bubble || bubble.__owOrcaDirty) return;
    bubble.__owOrcaDirty = true;
    state.dirtyBubbles.push(bubble);
  }

  function clearDirtyBubbles() {
    for (var i = 0; i < state.dirtyBubbles.length; i++) {
      var bubble = state.dirtyBubbles[i];
      if (bubble) bubble.__owOrcaDirty = false;
    }
    state.dirtyBubbles.length = 0;
  }

  function processAllBubbles(box) {
    var messages = box.querySelectorAll('.message');
    for (var i = 0; i < messages.length; i++) {
      if (!messageSender(messages[i])) continue;
      var bubble = messages[i].querySelector('.bubble');
      if (bubble) processBubble(bubble);
    }
  }

  function processDirtyBubbles() {
    for (var i = 0; i < state.dirtyBubbles.length; i++) {
      var bubble = state.dirtyBubbles[i];
      if (bubble && bubble.parentNode) processBubble(bubble);
    }
  }

  function process() {
    if (!isActive()) return;
    var box = findBox();
    if (!box) return;
    if (box !== state.box) checkBox();

    var personaName = currentPersonaName();
    state.batchIndex = 0;

    processGroups(box, personaName);

    if (state.hydrate) {
      // 首屏/切换会话/整列重画：已有历史消息只定稿，不播级联。
      settleAllMessages(box);
      state.hydrate = false;
    } else {
      var messages = box.querySelectorAll('.message');
      for (var i = 0; i < messages.length; i++) processCascade(messages, i);
    }
    state.batchIndex = 0;

    if (state.dirtyAll) {
      state.dirtyAll = false;
      processAllBubbles(box);
      clearDirtyBubbles();
    } else {
      processDirtyBubbles();
      clearDirtyBubbles();
    }
    // 滚动位置统一由 ConsoleApp 管控（它知道 nearBottom/锚点/恢复时机），
    // 这里读写 scrollTop 会和 app.js 的锚定互相打架。
  }

  /* ---------------------------------------------------------------------
   * Observers
   * ------------------------------------------------------------------- */

  function schedule() {
    if (state.scheduled) return;
    state.scheduled = true;
    var run = function () {
      state.scheduled = false;
      state.rafId = 0;
      process();
    };
    var raf = win.requestAnimationFrame;
    if (typeof raf === 'function') {
      state.rafId = raf.call(win, run);
      return;
    }
    state.rafId = win.setTimeout(run, 0);
  }

  function collectAddedMessages(nodes, out) {
    if (!nodes) return;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      if (node.classList && node.classList.contains('message')) out.push(node);
      else if (node.querySelectorAll) {
        var inner = node.querySelectorAll('.message');
        for (var j = 0; j < inner.length; j++) out.push(inner[j]);
      }
    }
  }

  function removedMessageCount(nodes) {
    var count = 0;
    if (!nodes) return 0;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      if (node.classList && node.classList.contains('message')) count += 1;
      else if (node.querySelectorAll) count += node.querySelectorAll('.message').length;
    }
    return count;
  }

  function messageIndexInBox(box, message) {
    var raw = message.getAttribute('data-index');
    if (raw !== null && raw !== '') {
      var n = parseInt(raw, 10);
      if (!isNaN(n) && String(n) === raw) return n;
    }
    var all = box.querySelectorAll('.message');
    for (var i = 0; i < all.length; i++) if (all[i] === message) return i;
    return 0;
  }

  function processAddedCascade(box, message) {
    if (!messageSender(message)) return;
    var index = messageIndexInBox(box, message);
    var key = messageKey(message, index);
    var seen = key ? !!state.seenKeys[key] : false;
    var owned = !!message.__owOrcaCascadeOwned;
    if (state.hydrate || message.getAttribute('data-streaming') === '1' ||
        !key || seen || (message.classList.contains(CASCADE) && !owned)) {
      settleMessage(message, key);
      return;
    }
    animateMessage(message, key);
  }

  function onMessagesMutated(records) {
    if (!isActive()) return;
    var i, j, k;
    var addedMessages = [];
    var removedMessages = 0;
    var box = state.box || findBox();
    for (i = 0; i < records.length; i++) {
      var record = records[i];
      if (record.type === 'characterData') {
        var targetBubble = closestBubble(record.target);
        if (targetBubble) markBubbleDirty(targetBubble);
        continue;
      }
      if (record.type !== 'childList') continue;

      targetBubble = closestBubble(record.target);
      if (targetBubble) markBubbleDirty(targetBubble);

      if (box && record.target === box) {
        removedMessages += removedMessageCount(record.removedNodes);
        collectAddedMessages(record.addedNodes, addedMessages);
      }

      var added = record.addedNodes || [];
      for (j = 0; j < added.length; j++) {
        var node = added[j];
        if (!node) continue;
        if (node.nodeType === 1) {
          if (node.classList && node.classList.contains('bubble')) markBubbleDirty(node);
          if (node.querySelectorAll) {
            var inner = node.querySelectorAll('.bubble');
            for (k = 0; k < inner.length; k++) markBubbleDirty(inner[k]);
          }
        } else if (node.nodeType === 3) {
          targetBubble = closestBubble(node.parentNode);
          if (targetBubble) markBubbleDirty(targetBubble);
        }
      }
    }

    // 在同一轮微任务里同步定下入场类，保证在下一帧绘制前就生效：
    // 新消息从 0% 开始淡入（不会再先画一帧不透明再跳回 0），历史/克隆直接 settled。
    if (box) {
      if (state.hydrate || removedMessages > 0 || addedMessages.length > 1) {
        settleAllMessages(box);
        state.hydrate = false;
      } else if (addedMessages.length) {
        // batchIndex 不在每个观察者回调里清零：同一帧内分几批加入的消息仍能错开，
        // 上限由 animateMessage 封顶；process() 在下一帧开头/结尾归零。
        for (i = 0; i < addedMessages.length; i++) processAddedCascade(box, addedMessages[i]);
      }
    }
    schedule();
  }

  function checkBox() {
    var box = findBox();
    if (box === state.box) return;
    if (state.msgObserver) {
      try { state.msgObserver.disconnect(); } catch (e0) {}
      state.msgObserver = null;
    }
    state.box = box || null;
    state.dirtyAll = true;
    state.hydrate = true;
    clearDirtyBubbles();
    if (box && win.MutationObserver) {
      state.msgObserver = new win.MutationObserver(onMessagesMutated);
      state.msgObserver.observe(box, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
    if (isActive()) schedule();
  }

  function resetCascadeForInactive() {
    var box = state.box || findBox();
    if (!box) return;
    var nodes = box.querySelectorAll('.message.' + CASCADE);
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove(CASCADE);
  }

  function onThemeChanged() {
    var active = isActive();
    if (active) {
      state.dirtyAll = true;
      state.hydrate = true;
      checkBox();
      schedule();
    } else {
      resetCascadeForInactive();
    }
    state.lastActive = active;
  }

  function setupObservers() {
    if (!win.MutationObserver || !doc.documentElement) return;
    if (!state.themeObserver) {
      state.themeObserver = new win.MutationObserver(onThemeChanged);
      state.themeObserver.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: [THEME_ATTR]
      });
    }
    if (!state.domObserver) {
      state.domObserver = new win.MutationObserver(function () {
        var box = findBox();
        if (box !== state.box) checkBox();
      });
      state.domObserver.observe(doc.documentElement, {
        childList: true,
        subtree: true
      });
    }
  }

  /* ---------------------------------------------------------------------
   * Event delegation (bound once): reveal spoilers without invoking the
   * long-press action sheet or other bubble handlers.
   * ------------------------------------------------------------------- */

  function toggleSpoiler(spoiler) {
    if (!spoiler) return;
    var revealed = spoiler.classList.contains(REVEALED);
    if (revealed) spoiler.classList.remove(REVEALED);
    else spoiler.classList.add(REVEALED);
    spoiler.setAttribute('aria-pressed', revealed ? 'false' : 'true');
    spoiler.setAttribute('aria-label', revealed ? '点击揭示剧透' : '点击隐藏剧透');
  }

  function onDocClick(event) {
    if (!isActive()) return;
    var spoiler = closest(event.target, '.' + SPOILER);
    if (!spoiler) return;
    event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
    toggleSpoiler(spoiler);
  }

  function onDocKeydown(event) {
    if (!isActive()) return;
    var key = event.key;
    if (key !== 'Enter' && key !== ' ' && key !== 'Spacebar' && key !== 'Space') return;
    var spoiler = closest(event.target, '.' + SPOILER);
    if (!spoiler) return;
    event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
    if (event.repeat) return;
    toggleSpoiler(spoiler);
  }

  function stopSpoilerEvent(event) {
    if (!isActive()) return;
    var spoiler = closest(event.target, '.' + SPOILER);
    if (!spoiler) return;
    if (event.type === 'contextmenu' && event.preventDefault) event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
  }

  function bindEvents() {
    if (state.eventsBound) return;
    state.eventsBound = true;
    // Capture phase is essential: qq.js binds its own touchstart/mousedown
    // long-press handlers on document (bubble phase) before this file loads.
    doc.addEventListener('click', onDocClick, true);
    doc.addEventListener('keydown', onDocKeydown, true);
    doc.addEventListener('touchstart', stopSpoilerEvent, { passive: true, capture: true });
    doc.addEventListener('mousedown', stopSpoilerEvent, true);
    doc.addEventListener('contextmenu', stopSpoilerEvent, true);
  }

  /* ---------------------------------------------------------------------
   * Boot
   * ------------------------------------------------------------------- */

  function refresh() {
    ensureStyle();
    bindEvents();
    setupObservers();
    checkBox();
    if (isActive()) {
      state.dirtyAll = true;
      state.hydrate = true;
      schedule();
    }
  }

  function start() {
    state.lastActive = isActive();
    refresh();
  }

  win.__owOrcaMessages = {
    version: VERSION,
    refresh: refresh
  };

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
