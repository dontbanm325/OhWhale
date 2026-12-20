window.__ModuleLoader__.load({
  id: 'dsh-whalelife-memory',
  factory(require) {
    const reportClientError = (error) => {
      try {
        const message = String(error?.stack || error?.message || error).slice(0, 8000);
        void fetch('/dsh-whalelife-memory/client-error', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message }),
        }).catch(() => {});
      } catch {
        // diagnostics must never mask the original error
      }
    };
    try {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;
    const NS = 'wlMemory';
    const API = '/dsh-whalelife-memory';

    const dict = {
      zh: {
        title: 'WhaleLife 记忆',
        subtitle: 'DSH 共享事实与对话记忆，导出为 WhaleLife 原生备份；一键导入会先生成最新文件，再合并恢复。',
        refresh: '刷新',
        refreshing: '刷新中…',
        generate: '生成记忆文件',
        generating: '生成中…',
        download: '下载 .whalemem',
        import: '一键导入 WhaleLife',
        importing: '导入中…',
        factsCard: '共享事实',
        factsCardHint: '会随导出写入 WhaleLife 的 facts.md，也会作为背景注入当前对话。',
        dshCard: '可导出的 DSH 记忆',
        dshCardHint: '会话 / 用户与助手消息；不含工具调用与思考内容。',
        dshUnavailable: '会话查询服务不可用',
        targetCard: 'WhaleLife 目标',
        targetCardHint: '导入会先生成最新文件，保留原记忆与人格，再调用 WhaleLife 记忆管理恢复。',
        latestCard: '最新记忆文件',
        latestCardHint: '包含完整原生备份结构的单文件归档。',
        api: '控制台',
        online: '已响应',
        offline: '未运行',
        unset: '尚未配置',
        noExport: '还没有生成记忆文件',
        needExport: '请先生成一份记忆文件',
        needTarget: '请先在下方配置有效的 WhaleLife 根目录，保存连接设置后再导入',
        needDirty: '连接设置有未保存的更改，请先保存连接设置再导入',
        importHint: '先生成最新记忆文件，再合并现有 WhaleLife 记忆并调用其记忆管理器恢复',
        nextNeedTarget: '下一步：在下方填写 WhaleLife 根目录并保存连接设置。',
        nextBadTarget: '下一步：WhaleLife 路径无效，请修正后重新保存连接设置。',
        nextDirty: '连接设置有未保存的更改，保存后才能导入；当前未保存的路径或地址不会被使用。',
        nextOffline: 'WhaleLife 控制台当前未运行：一键导入仍会生成最新记忆文件，并把合并备份安装到其备份目录；启动 WhaleLife 后到“记忆管理 → 备份与恢复”恢复即可。',
        nextReady: '一键导入会先生成最新记忆文件，再合并现有记忆并调用 WhaleLife 记忆管理器恢复。',
        factsTitle: '共享事实',
        factsHint: '一条一条添加；单条最多 2000 字，粘贴的多行会合并为空格；条数上限可在插件配置中调整。这些是背景资料，不是系统指令。',
        factInputLabel: '添加共享事实',
        factPlaceholder: '例如：用户偏好简洁的中文回答',
        addFact: '添加事实',
        adding: '添加中…',
        factsEmpty: '还没有共享事实。',
        factsLimitReached: '已达到共享事实条数上限，请先删除旧事实再添加。',
        remove: '删除事实',
        removeFactNamed: '删除事实：{text}',
        factAdded: '已添加共享事实。',
        factDuplicate: '这条事实已经存在。',
        factRemoved: '已删除共享事实。',
        factNotRemoved: '没有找到要删除的事实。',
        settingsTitle: 'WhaleLife 连接',
        settingsHint: '填写本机 WhaleLife 实例根目录（包含 config/config.json 与 memory/index.json）。路径只保存在这台电脑。',
        rootLabel: 'WhaleLife 根目录',
        rootPlaceholder: '例如 D:\\whalelife 或 /home/me/whalelife',
        rootHelp: '必须指向已经启动过一次、记忆已初始化的 WhaleLife 根目录。',
        urlLabel: 'WhaleLife 控制台地址',
        urlPlaceholder: 'http://127.0.0.1:9270',
        urlHelp: '仅支持本机回环地址；留空时自动使用根目录配置中的 web.port。',
        saveSettings: '保存连接设置',
        saving: '保存中…',
        settingsSaved: '连接设置已保存。',
        settingsSavedInvalid: '设置已保存，但 WhaleLife 路径无效：{error}',
        openWhaleLife: '打开 WhaleLife 记忆管理',
        exportsTitle: '记忆文件记录',
        exportsEmpty: '生成记忆文件后会显示在这里。',
        exportSummary: '{sessions} 个会话 · {messages} 条消息 · {facts} 条事实 · {size}',
        importsTitle: '最近导入',
        generatedNotice: '已生成记忆文件：{sessions} 个会话、{messages} 条消息、{facts} 条事实（{size}）。',
        generatedWarnings: '有 {count} 条提示，详见“最新记忆文件”。',
        warningsCount: '提示（{count}）',
        importRestored: '已生成最新记忆文件并导入恢复；导入前的 WhaleLife 记忆已自动备份。',
        importStaged: '合并备份已安装到 WhaleLife 的 backups/memory（ID：{id}），但自动恢复未完成：{error}。当前 WhaleLife 记忆尚未改变；请启动 WhaleLife 后打开 {url} → 记忆管理 → 备份与恢复，恢复该备份（无需重新生成）。',
        importStats: '新增 {messages} 条消息、{facts} 条事实；WhaleLife 备份 ID：{id}。',
        countsOnly: '新增 {messages} 条消息、{facts} 条事实。',
        importWarnings: '导入过程有 {count} 条提示。',
        targetValid: '路径有效',
        targetInvalid: '路径无效',
        targetMissing: '未配置',
        unsavedBadge: '有未保存的更改',
        loading: '正在读取记忆状态…',
        loadError: '读取失败：{error}',
        retry: '重试',
        dataDir: '本地数据目录',
        warnings: '提示',
        restoreDone: '已恢复',
        restoreStaged: '已安装备份，待恢复',
        restoreAction: '去恢复',
      },
      en: {
        title: 'WhaleLife memory',
        subtitle: 'Shared DSH facts and conversation memory, exported as a native WhaleLife backup; Import generates a fresh file first, then merges and restores it.',
        refresh: 'Refresh',
        refreshing: 'Refreshing…',
        generate: 'Generate memory file',
        generating: 'Generating…',
        download: 'Download .whalemem',
        import: 'Import into WhaleLife',
        importing: 'Importing…',
        factsCard: 'Shared facts',
        factsCardHint: 'Exported into WhaleLife facts.md and injected as background for the current conversation.',
        dshCard: 'Exportable DSH memory',
        dshCardHint: 'Sessions / user and assistant messages; tool calls and reasoning are excluded.',
        dshUnavailable: 'Session query service unavailable',
        targetCard: 'WhaleLife target',
        targetCardHint: 'Import generates a fresh file, preserves existing memory and personas, then calls WhaleLife memory restore.',
        latestCard: 'Latest memory file',
        latestCardHint: 'A single archive carrying the complete native backup layout.',
        api: 'Console',
        online: 'responding',
        offline: 'not running',
        unset: 'Not configured',
        noExport: 'No memory file generated yet',
        needExport: 'Generate a memory file first',
        needTarget: 'Configure and save a valid WhaleLife root below before importing',
        needDirty: 'Save the unsaved connection changes before importing',
        importHint: 'Generate a fresh memory file, merge with existing WhaleLife memory, and restore through its memory manager',
        nextNeedTarget: 'Next: enter the WhaleLife root below and save the connection.',
        nextBadTarget: 'Next: the WhaleLife path is invalid; fix it and save the connection again.',
        nextDirty: 'Connection settings have unsaved changes. Save them before importing; the unsaved path or URL is not used.',
        nextOffline: 'The WhaleLife console is not running. Import still generates a fresh memory file and stages the merged backup under backups/memory; after starting WhaleLife, restore it from Memory → Backups and restore.',
        nextReady: 'Import generates a fresh memory file, merges existing memory, and restores it through WhaleLife memory manager.',
        factsTitle: 'Shared facts',
        factsHint: 'Add one fact at a time (up to 2000 characters); pasted line breaks are joined with spaces. The count limit is configurable in the plugin settings. Background material, not system instructions.',
        factInputLabel: 'Add a shared fact',
        factPlaceholder: 'For example: Prefers concise answers in Chinese',
        addFact: 'Add fact',
        adding: 'Adding…',
        factsEmpty: 'No shared facts yet.',
        factsLimitReached: 'The shared-fact limit has been reached. Remove an old fact first.',
        remove: 'Remove fact',
        removeFactNamed: 'Remove fact: {text}',
        factAdded: 'Shared fact added.',
        factDuplicate: 'That fact already exists.',
        factRemoved: 'Shared fact removed.',
        factNotRemoved: 'No matching fact was found.',
        settingsTitle: 'WhaleLife connection',
        settingsHint: 'Point to the local WhaleLife instance root (with config/config.json and memory/index.json). Saved only on this computer.',
        rootLabel: 'WhaleLife root',
        rootPlaceholder: 'e.g. D:\\whalelife or /home/me/whalelife',
        rootHelp: 'Must be an initialized WhaleLife root that has been started at least once.',
        urlLabel: 'WhaleLife console URL',
        urlPlaceholder: 'http://127.0.0.1:9270',
        urlHelp: 'Loopback addresses only; when blank, the root config web.port is used.',
        saveSettings: 'Save connection',
        saving: 'Saving…',
        settingsSaved: 'Connection settings saved.',
        settingsSavedInvalid: 'Settings saved, but the WhaleLife path is invalid: {error}',
        openWhaleLife: 'Open WhaleLife memory manager',
        exportsTitle: 'Memory file history',
        exportsEmpty: 'Generated memory files will appear here.',
        exportSummary: '{sessions} sessions · {messages} messages · {facts} facts · {size}',
        importsTitle: 'Recent imports',
        generatedNotice: 'Memory file generated: {sessions} sessions, {messages} messages, {facts} facts ({size}).',
        generatedWarnings: '{count} notices recorded; see Latest memory file.',
        warningsCount: 'Notices ({count})',
        importRestored: 'Fresh memory file generated and restored; the previous WhaleLife memory was backed up automatically.',
        importStaged: 'Merged backup staged under WhaleLife backups/memory (ID: {id}), but automatic restore did not finish: {error}. Current WhaleLife memory is unchanged; after starting WhaleLife, open {url} → Memory → Backups and restore and restore this backup (no regeneration needed).',
        importStats: 'Added {messages} messages and {facts} facts; WhaleLife backup ID: {id}.',
        countsOnly: 'Added {messages} messages and {facts} facts.',
        importWarnings: '{count} notices during import.',
        targetValid: 'Valid path',
        targetInvalid: 'Invalid path',
        targetMissing: 'Not configured',
        unsavedBadge: 'Unsaved changes',
        loading: 'Loading memory status…',
        loadError: 'Failed to load: {error}',
        retry: 'Retry',
        dataDir: 'Local data directory',
        warnings: 'Notice',
        restoreDone: 'Restored',
        restoreStaged: 'Backup staged, restore pending',
        restoreAction: 'Restore now',
      },
    };

    function fmt(template, vars = {}) {
      return String(template ?? '').replace(/\{(\w+)\}/g, (_, key) => (vars[key] === undefined ? '' : String(vars[key])));
    }

    function fallbackTranslate(key) {
      const language = typeof navigator !== 'undefined' ? String(navigator.language || '') : '';
      const table = /^zh/i.test(language) ? dict.zh : dict.en;
      return table[key] ?? dict.en[key] ?? key;
    }

    async function api(path, options = {}) {
      const response = await fetch(`${API}${path}`, {
        cache: 'no-store',
        credentials: 'same-origin',
        ...options,
        headers: {
          ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(options.headers || {}),
        },
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        // reported below
      }
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error(payload?.error || `HTTP ${response.status}`);
      }
      return payload.data;
    }

    function formatBytes(value) {
      const number = Number(value) || 0;
      if (number < 1024) return `${number} B`;
      if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`;
      return `${(number / 1024 / 1024).toFixed(2)} MB`;
    }

    function formatDate(value) {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return String(value ?? '');
      try {
        return date.toLocaleString();
      } catch {
        return date.toISOString();
      }
    }

    function shorten(value, maximum = 40) {
      const chars = Array.from(String(value ?? ''));
      return chars.length <= maximum ? chars.join('') : chars.slice(0, maximum).join('') + '…';
    }

    function WhaleMark({ size = 24 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 36 36',
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block' },
      },
        h('path', {
          d: 'M4.5 20.6c0-5.2 4.7-9.1 10.7-9.1 4.8 0 8.6 2.2 11 6 1.8-2.5 4.3-3.8 7-4-.8 2.2-.7 4.4.4 6.5-1.6.1-2.9.7-4.1 1.9-2 4.4-6.5 7-12.4 7C8.8 28.9 4.5 25.8 4.5 20.6Z',
          fill: 'currentColor',
        }),
        h('circle', { cx: 10.4, cy: 18.5, r: 1.3, fill: 'var(--dsw-alias-bg-layer-1, #fff)' }),
        h('path', { d: 'M17.2 24.2h5.6M19.7 21.3h3.1', stroke: 'var(--dsw-alias-bg-layer-1, #fff)', strokeWidth: 1.35, strokeLinecap: 'round', opacity: 0.9 })
      );
    }

    function SidebarIcon() {
      return h('span', { className: 'wlmem-side-icon', 'aria-hidden': true }, h(WhaleMark, { size: 18 }));
    }

    const CSS = `
.wlmem-page {
  --wl-line: var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.24));
  --wl-line-strong: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.42));
  --wl-fg: var(--dsw-alias-label-primary, currentColor);
  --wl-mute: var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 62%, transparent));
  --wl-bg: var(--dsw-alias-bg-base, transparent);
  --wl-card: var(--dsw-alias-bg-layer-1, transparent);
  --wl-card-2: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.07));
  --wl-brand: var(--dsw-alias-brand-primary, #3e78d6);
  --wl-ok: var(--dsw-alias-state-success-primary, #1e8e5a);
  --wl-warn: var(--dsw-alias-state-warn-primary, #a66a12);
  --wl-bad: var(--dsw-alias-state-error-primary, #c24141);
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  overflow: auto;
  color: var(--wl-fg);
  background: var(--wl-bg);
  font: inherit;
  font-size: var(--dsh-content-font-size, 14px);
  line-height: 1.55;
}
.wlmem-page *, .wlmem-page *::before, .wlmem-page *::after { box-sizing: border-box; }
.wlmem-side-icon { display: inline-flex; align-items: center; justify-content: center; color: currentColor; }
.wlmem-inner { max-width: 1080px; margin: 0 auto; padding: 24px clamp(14px, 3vw, 32px) 44px; display: flex; flex-direction: column; gap: 16px; }
.wlmem-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px 20px; }
.wlmem-head-main { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.wlmem-mark { flex: none; width: 42px; height: 42px; border-radius: 12px; border: 1px solid var(--wl-line); background: color-mix(in srgb, var(--wl-brand) 12%, var(--wl-card)); color: var(--wl-brand); display: inline-flex; align-items: center; justify-content: center; }
.wlmem-head-text { min-width: 0; }
.wlmem-head h1 { margin: 0; font-size: 1.45em; line-height: 1.3; font-weight: 650; letter-spacing: -0.01em; }
.wlmem-head p { margin: 4px 0 0; color: var(--wl-mute); max-width: 60ch; }
.wlmem-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; }
.wlmem-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--wl-line); background: var(--wl-card); color: var(--wl-fg); font: inherit; font-weight: 500; text-decoration: none; white-space: nowrap; cursor: pointer; transition: background 120ms ease, border-color 120ms ease; }
.wlmem-btn:hover:not(:disabled):not(.is-disabled) { background: var(--wl-card-2); border-color: var(--wl-line-strong); }
.wlmem-btn.primary { border-color: color-mix(in srgb, var(--wl-brand) 46%, var(--wl-line)); background: color-mix(in srgb, var(--wl-brand) 13%, var(--wl-card)); color: var(--wl-brand); font-weight: 600; }
.wlmem-btn.primary:hover:not(:disabled) { background: color-mix(in srgb, var(--wl-brand) 21%, var(--wl-card)); }
.wlmem-btn.accent { border-color: var(--wl-brand); background: var(--wl-brand); color: var(--wl-bg); font-weight: 600; }
.wlmem-btn.accent:hover:not(:disabled):not(.is-disabled) { background: color-mix(in srgb, var(--wl-brand) 88%, var(--wl-fg)); border-color: color-mix(in srgb, var(--wl-brand) 88%, var(--wl-fg)); }
.wlmem-btn:disabled, .wlmem-btn.is-disabled { opacity: 0.48; cursor: not-allowed; }
.wlmem-btn.small { height: 28px; padding: 0 10px; font-size: 0.9em; }
.wlmem-btn:focus-visible, .wlmem-input:focus-visible, .wlmem-icon-btn:focus-visible, .wlmem-link:focus-visible { outline: 2px solid var(--wl-brand); outline-offset: 2px; }
.wlmem-notice { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; padding: 10px 13px; border-radius: 10px; border: 1px solid var(--wl-line); background: var(--wl-card); overflow-wrap: anywhere; }
.wlmem-notice.ok { border-color: color-mix(in srgb, var(--wl-ok) 42%, var(--wl-line)); background: color-mix(in srgb, var(--wl-ok) 10%, var(--wl-card)); }
.wlmem-notice.warn { border-color: color-mix(in srgb, var(--wl-warn) 45%, var(--wl-line)); background: color-mix(in srgb, var(--wl-warn) 11%, var(--wl-card)); }
.wlmem-notice.err { border-color: color-mix(in srgb, var(--wl-bad) 45%, var(--wl-line)); background: color-mix(in srgb, var(--wl-bad) 10%, var(--wl-card)); }
.wlmem-link { color: var(--wl-brand); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; overflow-wrap: anywhere; }
.wlmem-link.is-disabled { opacity: 0.48; cursor: not-allowed; text-decoration: none; }
.wlmem-next-step { margin: 0; padding: 9px 12px; border-radius: 9px; border: 1px solid var(--wl-line); border-left: 3px solid var(--wl-brand); background: var(--wl-card); color: var(--wl-fg); font-size: 0.92em; overflow-wrap: anywhere; }
.wlmem-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.wlmem-mini { min-width: 0; padding: 14px 15px; border: 1px solid var(--wl-line); border-radius: 12px; background: var(--wl-card); display: flex; flex-direction: column; gap: 5px; }
.wlmem-mini h2 { margin: 0; font-size: 0.86em; font-weight: 600; color: var(--wl-mute); letter-spacing: 0.01em; }
.wlmem-stat { font-size: 1.4em; line-height: 1.25; font-weight: 650; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.wlmem-mini small, .wlmem-muted { color: var(--wl-mute); }
.wlmem-muted { font-size: 0.92em; }
.wlmem-mini code, .wlmem-code { display: block; font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 0.85em; color: var(--wl-fg); overflow-wrap: anywhere; }
.wlmem-mini .wlmem-muted { margin-top: auto; font-size: 0.86em; }
.wlmem-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.wlmem-badge { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 0.8em; font-weight: 600; white-space: nowrap; border: 1px solid var(--wl-line); color: var(--wl-mute); background: var(--wl-card-2); }
.wlmem-badge.ok { color: var(--wl-ok); border-color: color-mix(in srgb, var(--wl-ok) 42%, var(--wl-line)); background: color-mix(in srgb, var(--wl-ok) 11%, transparent); }
.wlmem-badge.warn { color: var(--wl-warn); border-color: color-mix(in srgb, var(--wl-warn) 42%, var(--wl-line)); background: color-mix(in srgb, var(--wl-warn) 11%, transparent); }
.wlmem-badge.bad { color: var(--wl-bad); border-color: color-mix(in srgb, var(--wl-bad) 42%, var(--wl-line)); background: color-mix(in srgb, var(--wl-bad) 11%, transparent); }
.wlmem-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: 16px; align-items: start; }
.wlmem-card { min-width: 0; padding: 16px 18px; border: 1px solid var(--wl-line); border-radius: 12px; background: var(--wl-card); display: flex; flex-direction: column; gap: 10px; }
.wlmem-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.wlmem-card h2 { margin: 0; font-size: 1.05em; font-weight: 620; }
.wlmem-count { color: var(--wl-mute); font-size: 0.86em; white-space: nowrap; }
.wlmem-fact-form { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; }
.wlmem-input { width: 100%; min-height: 36px; padding: 8px 10px; border: 1px solid var(--wl-line); border-radius: 8px; background: var(--wl-card-2); color: var(--wl-fg); font: inherit; line-height: 1.45; }
.wlmem-input::placeholder { color: var(--wl-mute); opacity: 0.85; }
.wlmem-input:disabled { opacity: 0.6; }
.wlmem-textarea { resize: vertical; min-height: 64px; }
.wlmem-fact-list { list-style: none; margin: 2px 0 0; padding: 0; display: flex; flex-direction: column; }
.wlmem-fact-item { display: flex; align-items: flex-start; gap: 10px; padding: 10px 0; border-top: 1px solid var(--wl-line); }
.wlmem-fact-text { flex: 1; min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.wlmem-icon-btn { flex: none; width: 28px; height: 28px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--wl-mute); font: inherit; font-size: 1.15em; line-height: 1; cursor: pointer; }
.wlmem-icon-btn:hover:not(:disabled) { color: var(--wl-bad); border-color: color-mix(in srgb, var(--wl-bad) 34%, var(--wl-line)); background: color-mix(in srgb, var(--wl-bad) 8%, transparent); }
.wlmem-icon-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.wlmem-empty { margin: 2px 0; padding: 12px 0 2px; color: var(--wl-mute); }
.wlmem-field { display: flex; flex-direction: column; gap: 5px; }
.wlmem-label { font-weight: 550; font-size: 0.92em; }
.wlmem-help { margin: -5px 0 0; color: var(--wl-mute); font-size: 0.84em; overflow-wrap: anywhere; }
.wlmem-form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-top: 2px; }
.wlmem-warn-text { margin: 0; padding: 8px 10px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--wl-warn) 40%, var(--wl-line)); background: color-mix(in srgb, var(--wl-warn) 9%, transparent); color: var(--wl-fg); font-size: 0.9em; overflow-wrap: anywhere; }
.wlmem-wide { width: 100%; }
.wlmem-export-list { display: flex; flex-direction: column; }
.wlmem-export-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--wl-line); }
.wlmem-export-row:first-child { border-top: 0; }
.wlmem-export-main { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.wlmem-export-id { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 0.88em; font-weight: 500; overflow-wrap: anywhere; }
.wlmem-foot { margin: 2px 0 0; color: var(--wl-mute); font-size: 0.82em; overflow-wrap: anywhere; }
.wlmem-details { margin-top: 2px; font-size: 0.86em; }
.wlmem-details summary { cursor: pointer; color: var(--wl-mute); }
.wlmem-warning-list { margin: 6px 0 0; padding-left: 18px; color: var(--wl-mute); max-height: 120px; overflow: auto; overflow-wrap: anywhere; }
.wlmem-warning-list li { margin: 2px 0; }
.wlmem-state-box { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 110px; }
.wlmem-state-box p { margin: 0; color: var(--wl-mute); overflow-wrap: anywhere; }
@media (max-width: 920px) {
  .wlmem-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wlmem-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 620px) {
  .wlmem-inner { padding: 16px 12px 32px; }
  .wlmem-cards { grid-template-columns: minmax(0, 1fr); }
  .wlmem-actions { justify-content: flex-start; }
  .wlmem-head h1 { font-size: 1.25em; }
  .wlmem-export-row { align-items: flex-start; flex-direction: column; }
}
`;

    function MemoryPage({ t = fallbackTranslate } = {}) {
      const [data, setData] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState('');
      const [notice, setNotice] = useState(null);
      const [busy, setBusy] = useState('');
      const [factDraft, setFactDraft] = useState('');
      const [rootDraft, setRootDraft] = useState('');
      const [urlDraft, setUrlDraft] = useState('');
      const [dirty, setDirty] = useState(false);
      const dirtyRef = useRef(false);
      const urlTouchedRef = useRef(false);
      const aliveRef = useRef(true);

      const applyDrafts = useCallback((value) => {
        if (!dirtyRef.current) {
          setRootDraft(value?.settings?.whaleLifeRoot || value?.target?.root || '');
          setUrlDraft(value?.target?.url ?? '');
        }
      }, []);

      const load = useCallback(async (initial = false) => {
        if (initial) setLoading(true);
        setError('');
        try {
          const value = await api('/status');
          if (!aliveRef.current) return null;
          setData(value);
          applyDrafts(value);
          return value;
        } catch (reason) {
          if (!aliveRef.current) return null;
          setError(String(reason?.message ?? reason));
          return null;
        } finally {
          if (aliveRef.current) setLoading(false);
        }
      }, [applyDrafts]);

      useEffect(() => {
        aliveRef.current = true;
        void load(true);
        return () => {
          aliveRef.current = false;
        };
      }, [load]);

      const refresh = async () => {
        if (busy) return;
        setBusy('refresh');
        setNotice(null);
        await load(false);
        setBusy('');
      };

      const handleGenerate = async () => {
        if (busy) return;
        setBusy('export');
        setNotice(null);
        try {
          const result = await api('/export', { method: 'POST', body: '{}' });
          if (!aliveRef.current) return;
          let text = fmt(t('generatedNotice'), {
            sessions: result.sessions,
            messages: result.messages,
            facts: result.facts,
            size: formatBytes(result.bytes),
          });
          if (result.warnings?.length) text += ' ' + fmt(t('generatedWarnings'), { count: result.warnings.length });
          setNotice({
            kind: result.warnings?.length ? 'warn' : 'ok',
            text,
          });
          await load(false);
        } catch (reason) {
          if (aliveRef.current) setNotice({ kind: 'err', text: String(reason?.message ?? reason) });
        } finally {
          if (aliveRef.current) setBusy('');
        }
      };

      const handleImport = async () => {
        if (busy || !data?.target?.valid || dirtyRef.current) return;
        const consoleWasReachable = Boolean(data?.target?.apiReachable);
        setBusy('import');
        setNotice(null);
        try {
          const result = await api('/import', { method: 'POST', body: JSON.stringify({ fresh: true }) });
          if (!aliveRef.current) return;
          const messages = result.stats?.messagesAdded ?? 0;
          const factsAdded = result.stats?.factsAdded ?? 0;
          let text;
          if (result.restored) {
            text = `${t('importRestored')} ${fmt(t('importStats'), { messages, facts: factsAdded, id: result.backupId })}`;
          } else {
            text = `${fmt(t('importStaged'), {
              error: result.apiError || t('offline'),
              url: result.consoleUrl || (status?.root || ''),
              id: result.backupId,
            })} ${fmt(t('countsOnly'), { messages, facts: factsAdded })}`;
          }
          if (result.warnings?.length) text += ' ' + fmt(t('importWarnings'), { count: result.warnings.length });
          setNotice({
            kind: result.restored ? 'ok' : 'warn',
            text,
            link: result.consoleUrl && (result.restored || consoleWasReachable)
              ? { href: result.consoleUrl, label: t('openWhaleLife') }
              : null,
          });
          await load(false);
        } catch (reason) {
          if (aliveRef.current) setNotice({ kind: 'err', text: String(reason?.message ?? reason) });
        } finally {
          if (aliveRef.current) setBusy('');
        }
      };

      const handleAddFact = async () => {
        const text = factDraft.trim();
        if (!text || busy) return;
        setBusy('fact-add');
        setNotice(null);
        try {
          const result = await api('/facts', { method: 'POST', body: JSON.stringify({ op: 'add', text }) });
          if (!aliveRef.current) return;
          setData((previous) => previous ? { ...previous, facts: result.facts } : previous);
          setFactDraft('');
          setNotice({ kind: result.result.added ? 'ok' : 'warn', text: result.result.added ? t('factAdded') : t('factDuplicate') });
        } catch (reason) {
          if (aliveRef.current) setNotice({ kind: 'err', text: String(reason?.message ?? reason) });
        } finally {
          if (aliveRef.current) setBusy('');
        }
      };

      const handleRemoveFact = async (item) => {
        if (busy) return;
        setBusy(`fact-remove:${item.id}`);
        setNotice(null);
        try {
          const result = await api('/facts', { method: 'POST', body: JSON.stringify({ op: 'remove', id: item.id }) });
          if (!aliveRef.current) return;
          setData((previous) => previous ? { ...previous, facts: result.facts } : previous);
          setNotice({ kind: result.result.removed ? 'ok' : 'warn', text: result.result.removed ? t('factRemoved') : t('factNotRemoved') });
        } catch (reason) {
          if (aliveRef.current) setNotice({ kind: 'err', text: String(reason?.message ?? reason) });
        } finally {
          if (aliveRef.current) setBusy('');
        }
      };

      const handleSaveSettings = async () => {
        if (busy) return;
        setBusy('settings');
        setNotice(null);
        try {
          const hasSavedUrl = Boolean(data?.settings?.whaleLifeUrl);
          const payload = { whaleLifeRoot: rootDraft.trim() };
          if (urlTouchedRef.current || hasSavedUrl) payload.whaleLifeUrl = urlDraft.trim();
          await api('/settings', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (!aliveRef.current) return;
          dirtyRef.current = false;
          urlTouchedRef.current = false;
          setDirty(false);
          const reloaded = await load(false);
          if (!aliveRef.current || !reloaded) return;
          if (reloaded.target?.valid) {
            setNotice({ kind: 'ok', text: t('settingsSaved') });
          } else {
            setNotice({
              kind: 'warn',
              text: fmt(t('settingsSavedInvalid'), { error: reloaded.target?.error || t('targetInvalid') }),
            });
          }
        } catch (reason) {
          if (aliveRef.current) setNotice({ kind: 'err', text: String(reason?.message ?? reason) });
        } finally {
          if (aliveRef.current) setBusy('');
        }
      };

      const status = data?.target;
      const latest = data?.exports?.latest;
      const facts = data?.facts ?? { items: [], count: 0, max: 0 };
      const busyAction = Boolean(busy) && !busy.startsWith('fact-remove:');
      const canImport = Boolean(status?.valid) && !busy && !dirty;
      const importReason = dirty
        ? t('needDirty')
        : !status?.configured || !status?.valid
          ? (!status?.configured ? t('needTarget') : (status?.error || t('needTarget')))
          : t('importHint');
      const nextStep = dirty
        ? t('nextDirty')
        : !status?.configured
          ? t('nextNeedTarget')
          : !status?.valid
            ? t('nextBadTarget')
            : !status?.apiReachable
              ? t('nextOffline')
              : t('nextReady');
      const canOpenConsole = Boolean(status?.valid && status?.apiReachable && !dirty);
      const rootDescribedBy = status?.error ? 'wlmem-root-help wlmem-root-error' : 'wlmem-root-help';
      const urlDescribedBy = status?.urlError ? 'wlmem-url-help wlmem-url-error' : 'wlmem-url-help';

      const targetBadge = !status || !status.configured
        ? h('span', { className: 'wlmem-badge warn' }, t('targetMissing'))
        : status.valid
          ? h('span', { className: 'wlmem-badge ok' }, t('targetValid'))
          : h('span', { className: 'wlmem-badge bad' }, t('targetInvalid'));
      const settingsBadge = dirty ? h('span', { className: 'wlmem-badge warn' }, t('unsavedBadge')) : targetBadge;

      return h('div', { className: 'wlmem-page', 'data-plugin': 'dsh-whalelife-memory' },
        h('style', null, CSS),
        h('div', { className: 'wlmem-inner' },
          h('header', { className: 'wlmem-head' },
            h('div', { className: 'wlmem-head-main' },
              h('div', { className: 'wlmem-mark' }, h(WhaleMark, { size: 28 })),
              h('div', { className: 'wlmem-head-text' },
                h('h1', null, t('title')),
                h('p', null, t('subtitle'))
              )
            ),
            h('div', { className: 'wlmem-actions' },
              h('button', { type: 'button', className: 'wlmem-btn', disabled: Boolean(busy), onClick: refresh }, t(busy === 'refresh' ? 'refreshing' : 'refresh')),
              h('button', { type: 'button', className: 'wlmem-btn primary', disabled: busyAction, onClick: handleGenerate }, t(busy === 'export' ? 'generating' : 'generate')),
              latest
                ? h('a', {
                  className: 'wlmem-btn',
                  href: latest.downloadUrl,
                  download: latest.file,
                  title: latest.file,
                }, t('download'))
                : h('button', {
                  type: 'button',
                  className: 'wlmem-btn',
                  disabled: true,
                  title: t('needExport'),
                }, t('download')),
              h('button', {
                type: 'button',
                className: 'wlmem-btn accent',
                disabled: !canImport,
                title: importReason,
                'aria-describedby': 'wlmem-next-step',
                onClick: handleImport,
              }, t(busy === 'import' ? 'importing' : 'import'))
            )
          ),
          data ? h('p', { id: 'wlmem-next-step', className: 'wlmem-next-step', role: 'status' }, nextStep) : null,

          notice ? h('div', { className: `wlmem-notice ${notice.kind}`, role: notice.kind === 'err' ? 'alert' : 'status' },
            h('span', null, notice.text),
            notice.link ? h('a', { className: 'wlmem-link', href: notice.link.href, target: '_blank', rel: 'noreferrer' }, notice.link.label) : null
          ) : null,
          error && data ? h('div', { className: 'wlmem-notice err', role: 'alert' }, fmt(t('loadError'), { error })) : null,

          loading && !data ? h('div', { className: 'wlmem-card wlmem-state-box' },
            h('p', null, t('loading'))
          ) : null,

          error && !data ? h('div', { className: 'wlmem-card wlmem-state-box' },
            h('p', null, fmt(t('loadError'), { error })),
            h('button', { type: 'button', className: 'wlmem-btn', onClick: () => void load(true) }, t('retry'))
          ) : null,

          data ? h(React.Fragment, null,
            h('section', { className: 'wlmem-cards', 'aria-label': t('title') },
              h('div', { className: 'wlmem-mini' },
                h('h2', null, t('factsCard')),
                h('strong', { className: 'wlmem-stat' }, `${facts.count} / ${facts.max}`),
                h('span', { className: 'wlmem-muted' }, t('factsCardHint'))
              ),
              h('div', { className: 'wlmem-mini' },
                h('h2', null, t('dshCard')),
                data.dsh?.available
                  ? h('strong', { className: 'wlmem-stat' }, `${data.dsh.sessions} / ${data.dsh.messages}`)
                  : h('strong', { className: 'wlmem-stat' }, '—'),
                h('span', { className: 'wlmem-muted' }, data.dsh?.available ? t('dshCardHint') : (data.dsh?.error || t('dshUnavailable')))
              ),
              h('div', { className: 'wlmem-mini' },
                h('h2', null, t('targetCard')),
                h('div', { className: 'wlmem-badges' },
                  targetBadge,
                  h('span', { className: `wlmem-badge ${status?.apiReachable ? 'ok' : ''}` }, `${t('api')}：${status?.apiReachable ? t('online') : t('offline')}`)
                ),
                h('code', { className: 'wlmem-code' }, status?.root || t('unset')),
                h('span', { className: 'wlmem-muted' }, t('targetCardHint'))
              ),
              h('div', { className: 'wlmem-mini' },
                h('h2', null, t('latestCard')),
                latest
                  ? h(React.Fragment, null,
                    h('strong', { className: 'wlmem-stat' }, formatBytes(latest.bytes)),
                    h('code', { className: 'wlmem-code' }, latest.file),
                    h('span', { className: 'wlmem-muted' }, formatDate(latest.createdAt)),
                    latest.warnings?.length ? h('details', { className: 'wlmem-details' },
                      h('summary', null, fmt(t('warningsCount'), { count: latest.warnings.length })),
                      h('ul', { className: 'wlmem-warning-list' },
                        latest.warnings.slice(0, 10).map((warning, index) => h('li', { key: index }, warning))
                      )
                    ) : null
                  )
                  : h('strong', { className: 'wlmem-stat' }, '—'),
                h('span', { className: 'wlmem-muted' }, latest ? t('latestCardHint') : t('noExport'))
              )
            ),

            h('section', { className: 'wlmem-grid' },
              h('div', { className: 'wlmem-card' },
                h('div', { className: 'wlmem-card-head' },
                  h('h2', null, t('factsTitle')),
                  h('span', { className: 'wlmem-count' }, `${facts.count} / ${facts.max}`)
                ),
                h('p', { id: 'wlmem-facts-hint', className: 'wlmem-muted', style: { margin: 0 } }, t('factsHint')),
                facts.count >= facts.max ? h('p', { className: 'wlmem-warn-text' }, t('factsLimitReached')) : null,
                h('form', {
                  className: 'wlmem-fact-form',
                  onSubmit: (event) => {
                    event.preventDefault();
                    void handleAddFact();
                  },
                },
                  h('textarea', {
                    className: 'wlmem-input wlmem-textarea',
                    rows: 2,
                    value: factDraft,
                    maxLength: 2000,
                    placeholder: t('factPlaceholder'),
                    'aria-label': t('factInputLabel'),
                    'aria-describedby': 'wlmem-facts-hint',
                    disabled: Boolean(busy),
                    onChange: (event) => setFactDraft(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                        event.preventDefault();
                        void handleAddFact();
                      }
                    },
                  }),
                  h('button', {
                    type: 'submit',
                    className: 'wlmem-btn primary',
                    disabled: Boolean(busy) || !factDraft.trim() || facts.count >= facts.max,
                  }, t(busy === 'fact-add' ? 'adding' : 'addFact'))
                ),
                facts.items.length
                  ? h('ul', { className: 'wlmem-fact-list' },
                    facts.items.map((item) => h('li', { key: item.id, className: 'wlmem-fact-item' },
                      h('span', { className: 'wlmem-fact-text' }, item.text),
                      h('button', {
                        type: 'button',
                        className: 'wlmem-icon-btn',
                        title: fmt(t('removeFactNamed'), { text: shorten(item.text) }),
                        'aria-label': fmt(t('removeFactNamed'), { text: shorten(item.text) }),
                        disabled: Boolean(busy),
                        onClick: () => void handleRemoveFact(item),
                      }, busy === `fact-remove:${item.id}` ? '…' : '×')
                    ))
                  )
                  : h('p', { className: 'wlmem-empty' }, t('factsEmpty'))
              ),

              h('div', { className: 'wlmem-card' },
                h('div', { className: 'wlmem-card-head' },
                  h('h2', null, t('settingsTitle')),
                  settingsBadge
                ),
                h('p', { className: 'wlmem-muted', style: { margin: 0 } }, t('settingsHint')),
                h('label', { className: 'wlmem-field' },
                  h('span', { className: 'wlmem-label' }, t('rootLabel')),
                  h('input', {
                    className: 'wlmem-input',
                    id: 'wlmem-root-input',
                    type: 'text',
                    value: rootDraft,
                    placeholder: t('rootPlaceholder'),
                    spellCheck: false,
                    autoComplete: 'off',
                    'aria-describedby': rootDescribedBy,
                    'aria-invalid': status?.error ? 'true' : undefined,
                    onChange: (event) => {
                      dirtyRef.current = true;
                      setDirty(true);
                      setRootDraft(event.target.value);
                    },
                  })
                ),
                h('p', { id: 'wlmem-root-help', className: 'wlmem-help' }, t('rootHelp')),
                h('label', { className: 'wlmem-field' },
                  h('span', { className: 'wlmem-label' }, t('urlLabel')),
                  h('input', {
                    className: 'wlmem-input',
                    id: 'wlmem-url-input',
                    type: 'url',
                    value: urlDraft,
                    placeholder: t('urlPlaceholder'),
                    spellCheck: false,
                    autoComplete: 'off',
                    'aria-describedby': urlDescribedBy,
                    'aria-invalid': status?.urlError ? 'true' : undefined,
                    onChange: (event) => {
                      dirtyRef.current = true;
                      urlTouchedRef.current = true;
                      setDirty(true);
                      setUrlDraft(event.target.value);
                    },
                  })
                ),
                h('p', { id: 'wlmem-url-help', className: 'wlmem-help' }, t('urlHelp')),
                h('div', { className: 'wlmem-form-actions' },
                  h('button', {
                    type: 'button',
                    className: 'wlmem-btn primary',
                    disabled: Boolean(busy),
                    onClick: () => void handleSaveSettings(),
                  }, t(busy === 'settings' ? 'saving' : 'saveSettings')),
                  canOpenConsole
                    ? h('a', { className: 'wlmem-link', href: status.consoleUrl, target: '_blank', rel: 'noreferrer' }, t('openWhaleLife'))
                    : h('span', { className: 'wlmem-link is-disabled', 'aria-disabled': 'true', title: dirty ? t('needDirty') : t('offline') }, t('openWhaleLife'))
                ),
                status?.error ? h('p', { id: 'wlmem-root-error', className: 'wlmem-warn-text' }, status.error) : null,
                status?.urlError ? h('p', { id: 'wlmem-url-error', className: 'wlmem-warn-text' }, status.urlError) : null
              )
            ),

            h('section', { className: 'wlmem-card wlmem-wide' },
              h('div', { className: 'wlmem-card-head' },
                h('h2', null, t('exportsTitle')),
                h('span', { className: 'wlmem-count' }, String(data.exports?.count ?? 0))
              ),
              data.exports?.items?.length
                ? h('div', { className: 'wlmem-export-list' },
                  data.exports.items.map((item) => h('div', { key: item.exportId, className: 'wlmem-export-row' },
                    h('div', { className: 'wlmem-export-main' },
                      h('strong', { className: 'wlmem-export-id' }, item.file),
                      h('span', { className: 'wlmem-muted' }, `${formatDate(item.createdAt)} · ${fmt(t('exportSummary'), {
                        sessions: item.sessions,
                        messages: item.messages,
                        facts: item.facts,
                        size: formatBytes(item.bytes),
                      })}${item.warnings?.length ? ` · ${fmt(t('warningsCount'), { count: item.warnings.length })}` : ''}`)
                    ),
                    h('a', { className: 'wlmem-btn small', href: item.downloadUrl, download: item.file }, t('download'))
                  ))
                )
                : h('p', { className: 'wlmem-empty' }, t('exportsEmpty'))
            ),

            data.imports?.length ? h('section', { className: 'wlmem-card wlmem-wide' },
              h('div', { className: 'wlmem-card-head' },
                h('h2', null, t('importsTitle')),
                h('span', { className: 'wlmem-count' }, String(data.imports.length))
              ),
              h('div', { className: 'wlmem-export-list' },
                data.imports.map((item, index) => h('div', { key: `${item.at}-${index}`, className: 'wlmem-export-row' },
                  h('div', { className: 'wlmem-export-main' },
                    h('strong', { className: 'wlmem-export-id' }, item.backupId || '—'),
                    h('span', { className: 'wlmem-muted' }, `${formatDate(item.at)} · ${item.restored ? t('restoreDone') : t('restoreStaged')}${item.apiError ? ` · ${item.apiError}` : ''}`)
                  ),
                  h('div', { className: 'wlmem-badges' },
                    !item.restored && item.consoleUrl && status?.apiReachable && !dirty
                      ? h('a', { className: 'wlmem-link', href: item.consoleUrl, target: '_blank', rel: 'noreferrer' }, t('restoreAction'))
                      : null,
                    h('span', { className: `wlmem-badge ${item.restored ? 'ok' : 'warn'}` }, item.restored ? t('restoreDone') : t('restoreStaged'))
                  )
                ))
              )
            ) : null,

            h('p', { className: 'wlmem-foot' }, `${t('dataDir')}: ${data.dataDir} · dsh-whalelife-memory v${data.pluginVersion}`)
          ) : null
        )
      );
    }

    function applyInner(ctx) {
      let t = fallbackTranslate;
      if (ctx.locale && typeof ctx.locale.register === 'function') {
        ctx.effect(() => ctx.locale.register(NS, { zh: dict.zh, en: dict.en }), 'whalelife memory locale');
        if (typeof ctx.locale.bind === 'function') t = ctx.locale.bind(NS);
      }
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'whalelife-memory',
        order: 35,
        label: () => t('title'),
      }, SidebarIcon));
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'whalelife-memory',
        inject: () => ({ t }),
      }, MemoryPage));
    }

    function apply(ctx) {
      try {
        return applyInner(ctx);
      } catch (error) {
        reportClientError(error);
        throw error;
      }
    }

    return { inject: ['slots', 'locale'], apply };
    } catch (error) {
      reportClientError(error);
      throw error;
    }
  },
});
