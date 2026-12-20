import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('client bundle registers locale, sidebar entry and main panel without throwing', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let registration;
  const sandbox = {
    window: { __ModuleLoader__: { load(value) { registration = value; } } },
    navigator: { language: 'zh-CN' },
    console,
    fetch: async () => ({ ok: true, json: async () => ({ ok: true, data: {} }) }),
  };
  vm.runInNewContext(source, sandbox, { filename: 'client.js' });
  assert.equal(registration.id, 'dsh-whalelife-memory');
  const React = {
    Fragment: 'Fragment',
    createElement() {},
    useState() {},
    useEffect() {},
    useCallback(fn) { return fn; },
    useRef() { return { current: null }; },
  };
  const exported = registration.factory((name) => {
    if (name === 'react') return React;
    throw new Error(`unexpected require: ${name}`);
  });
  assert.ok(exported.inject.includes('slots'));
  assert.ok(exported.inject.includes('locale'));
  const dictionaries = {};
  const slots = [];
  const ctx = {
    locale: {
      register(namespace, dicts) {
        dictionaries[namespace] = dicts;
        return () => {};
      },
      bind() {
        return (key) => key;
      },
    },
    slots: {
      inject(_name, callback) {
        return callback();
      },
      register(options, component) {
        slots.push({ options, component });
        return () => {};
      },
    },
    effect(callback) {
      return callback();
    },
  };
  exported.apply(ctx);
  assert.ok(dictionaries.wlMemory);
  assert.deepEqual(Object.keys(dictionaries.wlMemory.zh).sort(), Object.keys(dictionaries.wlMemory.en).sort());
  assert.ok(Object.keys(dictionaries.wlMemory.zh).length > 40);
  assert.ok(slots.some((entry) => entry.options.name === 'sidebar.panellist' && entry.options.id === 'whalelife-memory'));
  assert.ok(slots.some((entry) => entry.options.name === 'main' && entry.options.key === 'whalelife-memory'));
});

test('client failure reporting never masks the original error', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let registration;
  const sandbox = {
    window: { __ModuleLoader__: { load(value) { registration = value; } } },
    navigator: { language: 'en' },
    console,
    fetch() { throw new Error('network unavailable'); },
  };
  vm.runInNewContext(source, sandbox, { filename: 'client.js' });
  const exported = registration.factory(() => ({ createElement() {}, Fragment: 'Fragment', useState() {}, useEffect() {}, useCallback(fn) { return fn; }, useRef() { return { current: null }; } }));
  assert.throws(() => exported.apply(null), /Cannot read properties of null/);
});
