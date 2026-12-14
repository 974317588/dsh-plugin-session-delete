import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DIR = process.env.PLUGIN_DIR;
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sd-'));
const home = path.join(root, 'home');
const sessionsRoot = path.join(home, 'sessions');
const slug = 'workspace-slug';
const sessionDir = path.join(sessionsRoot, slug, 'session-fixture-stored');
const sessionFile = path.join(sessionDir, 'session.v4.jsonl.zstd');
await fs.mkdir(sessionDir, { recursive: true });
await fs.writeFile(sessionFile, 'log-bytes');
process.env.DSH_HOME = home;
const trashRoot = path.join(home, 'session-trash');

// ---- Host half -------------------------------------------------------
const routes = new Map();
const emitted = [];
const events = [];
const live = new Set(['fixture-live']);
const stored = new Map([
  ['fixture-stored', sessionFile],
  ['fixture-live', path.join(sessionsRoot, slug, 'session-fixture-live', 'session.v4.jsonl.zstd')],
]);
await fs.mkdir(path.dirname(stored.get('fixture-live')), { recursive: true });
await fs.writeFile(stored.get('fixture-live'), 'live-bytes');

const ctx = {
  logger: { warn() {}, info() {} },
  effect(fn) {
    const cleanup = fn();
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  },
  on(event, handler) {
    events.push([event, handler]);
    return () => {};
  },
  emit(name, payload) {
    emitted.push([name, payload]);
  },
  get(name) {
    if (name !== 'sessionQuery') return undefined;
    return {
      readTitle: async (id) => (id === 'fixture-stored' ? { title: 'Stored fixture' } : undefined),
    };
  },
  sessions: { get: (id) => (live.has(id) ? { id } : undefined) },
  sessionPersistence: {
    stat: async (id) =>
      stored.has(id) ? { header: { id, cwd: '/w' }, location: { kind: 'jsonl', path: stored.get(id) } } : undefined,
    list: async () => [{ sessionId: 'fixture-stored', location: { kind: 'jsonl', path: sessionFile } }],
  },
  connection: {
    fetch: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
  },
};

const host = await import(pathToFileURL(path.join(DIR, 'index.js')).href);
host.apply(ctx);

const del = routes.get('/api/session-delete');
const trash = routes.get('/api/session-trash');
assert.ok(del, 'delete route is registered');
assert.ok(trash, 'trash route is registered');
assert.deepEqual(del.methods, ['POST']);
assert.deepEqual(trash.methods, ['POST']);
assert.equal(del.requestBody, 'buffered');
assert.equal(trash.requestBody, 'buffered');

const call = async (route, body) => {
  const response = await route.fetch(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
};

// trash a stored session
const first = await call(del, { sessionIds: ['fixture-stored'] });
assert.equal(first.status, 200);
assert.equal(first.body.results[0].status, 'trashed');
const entryId = first.body.results[0].entryId;
assert.match(entryId, /^t[0-9a-z]+[0-9a-f]{6}$/);
await assert.rejects(fs.stat(sessionDir), 'the session directory left its place');
const meta = JSON.parse(await fs.readFile(path.join(trashRoot, entryId, 'meta.json'), 'utf8'));
assert.equal(meta.sessionId, 'fixture-stored');
assert.equal(meta.title, 'Stored fixture');
assert.equal(meta.slug, slug);
assert.equal(meta.dirName, 'session-fixture-stored');
assert.equal(meta.sessionsRoot, sessionsRoot);
assert.equal(meta.expiresAt - meta.deletedAt, 30 * 24 * 60 * 60 * 1000, 'retention is 30 days');
assert.equal(await fs.readFile(path.join(trashRoot, entryId, 'data', 'session.v4.jsonl.zstd'), 'utf8'), 'log-bytes');
assert.deepEqual(emitted.at(-1), ['api-session/removed', 'fixture-stored']);

// live session is queued and no longer a status of the delete route alone
const liveResult = await call(del, { sessionIds: ['fixture-live'] });
assert.equal(liveResult.body.results[0].status, 'active');
const missing = await call(del, { sessionIds: ['nope'] });
assert.equal(missing.body.results[0].status, 'missing');
assert.equal((await call(del, { sessionIds: [] })).status, 400);
assert.equal((await del.fetch(new Request('http://x/', { method: 'POST', body: 'not json' }))).status, 400);

// list
const listed = await call(trash, { action: 'list' });
assert.equal(listed.status, 200);
assert.equal(listed.body.retentionDays, 30);
assert.equal(listed.body.entries.length, 1);
assert.equal(listed.body.entries[0].entryId, entryId);
assert.equal(listed.body.entries[0].daysLeft, 30);
assert.equal(listed.body.entries[0].title, 'Stored fixture');

// restore
const restored = await call(trash, { action: 'restore', entryId });
assert.equal(restored.body.status, 'restored');
assert.equal(restored.body.sessionId, 'fixture-stored');
assert.equal(await fs.readFile(sessionFile, 'utf8'), 'log-bytes', 'the log came back byte for byte');
await assert.rejects(fs.stat(path.join(trashRoot, entryId)), 'the trash entry is gone after restore');
const added = emitted.at(-1);
assert.equal(added[0], 'api-session/added');
assert.equal(added[1].sessionId, 'fixture-stored');
assert.equal(added[1].running, false);
assert.equal(added[1].formatStatus, 'current');

// trash again, then purge
const again = await call(del, { sessionIds: ['fixture-stored'] });
const secondEntry = again.body.results[0].entryId;
const purge = await call(trash, { action: 'purge', entryId: secondEntry });
assert.equal(purge.body.status, 'purged');
await assert.rejects(fs.stat(path.join(trashRoot, secondEntry)));
assert.equal((await call(trash, { action: 'list' })).body.entries.length, 0);
assert.equal((await call(trash, { action: 'restore', entryId: 'nope' })).status, 500);
assert.equal((await call(trash, { action: 'restore' })).status, 400);
assert.equal((await call(trash, { action: 'explode' })).status, 400);

// expired entries are swept
const expired = path.join(trashRoot, 'texpired000000');
await fs.mkdir(path.join(expired, 'data'), { recursive: true });
await fs.writeFile(
  path.join(expired, 'meta.json'),
  JSON.stringify({ sessionId: 'old', deletedAt: 1, expiresAt: Date.now() - 1000, slug, dirName: 'session-old' }),
);
const afterSweep = await call(trash, { action: 'list' });
assert.equal(afterSweep.body.entries.some((entry) => entry.entryId === 'texpired000000'), false, 'an expired entry is purged');
await assert.rejects(fs.stat(expired));

// empty drops everything left (the fixture log is recreated first: purge removed it)
await fs.mkdir(sessionDir, { recursive: true });
await fs.writeFile(sessionFile, 'log-again');
await call(del, { sessionIds: ['fixture-stored'] });
const emptied = await call(trash, { action: 'empty' });
assert.equal(emptied.body.status, 'emptied');
assert.equal(emptied.body.count, 1);
assert.equal((await call(trash, { action: 'list' })).body.entries.length, 0);

// a live session is trashed once the store reports disposal
await call(del, { sessionIds: ['fixture-live'] });
const disposal = events.find(([event]) => event === 'session/disposed');
assert.ok(disposal, 'the plugin listens for session/disposed');
live.delete('fixture-live');
disposal[1]({ id: 'fixture-live' });
await new Promise((resolve) => setTimeout(resolve, 2000));
const deferred = (await call(trash, { action: 'list' })).body.entries;
assert.equal(deferred.length, 1, 'the queued session reached the recycle bin');
assert.equal(deferred[0].sessionId, 'fixture-live');
console.log('host ok');

// ---- Client half ----------------------------------------------------
let spec;
globalThis.window = { __ModuleLoader__: { load: (loaded) => { spec = loaded; } } };
await import(pathToFileURL(path.join(DIR, 'client.js')).href);
assert.equal(spec.id, '@local/dsh-plugin-session-delete');

const required = [];
const reactStub = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
};
const mod = spec.factory((name) => {
  required.push(name);
  assert.equal(name, 'react');
  return reactStub;
});
assert.deepEqual(mod.inject, ['contextMenus', 'locale', 'slots']);

const fetches = [];
globalThis.fetch = async (url, init) => {
  fetches.push({ url, body: JSON.parse(init.body) });
  const request = JSON.parse(init.body);
  const body =
    url === 'api/session-delete'
      ? { results: [{ id: 's-1', status: 'trashed', entryId: 'tnew' }] }
      : request.action === 'list'
      ? {
          retentionDays: 30,
          entries: [
            { entryId: 'tabc123456', sessionId: 's-1', title: 'Old chat', deletedAt: Date.now() - 86400000, expiresAt: Date.now() + 86400000, daysLeft: 29 },
          ],
        }
      : { status: 'ok' };
  return { ok: true, status: 200, json: async () => body };
};

const toasts = [];
const registrations = [];
const dictionaries = new Map();
let menus = [];
const clientCtx = {
  effect(fn) {
    const cleanup = fn();
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  },
  locale: {
    register(ns, dictionary) {
      dictionaries.set(ns, dictionary);
      return () => {};
    },
    bind(ns) {
      return (key, params) => {
        const table = dictionaries.get(ns) || {};
        const template = (table.zh && table.zh[key]) || key;
        if (!params) return template;
        return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
      };
    },
  },
  slots: {
    inject(name, factory) {
      for (const registration of factory()) registrations.push({ slot: name, registration });
    },
    register(options, component) {
      return Object.assign({ component }, options);
    },
  },
  contextMenus: {
    register(contribution) {
      menus.push(contribution);
      return () => {};
    },
    notify(message, success) {
      toasts.push({ message, success });
    },
  },
};

mod.apply(clientCtx);
await new Promise((resolve) => setTimeout(resolve, 50));

const slots = new Map(registrations.map((entry) => [entry.slot, entry.registration]));
assert.ok(slots.has('contextMenu.icon'));
assert.ok(slots.has('sidebar.footer.action'));
assert.ok(slots.has('shell.overlay'));
assert.equal(slots.get('contextMenu.icon').key, 'session-delete.trash');
assert.equal(slots.get('sidebar.footer.action').name, 'sidebar.footer.action');
assert.equal(slots.get('sidebar.footer.action').id, 'session-delete.bin');
assert.equal(slots.get('shell.overlay').name, 'shell.overlay');
assert.equal(slots.get('shell.overlay').id, 'session-delete.panel');
assert.equal(dictionaries.get('session-delete').zh['panel.title'], '会话回收站');

const t = clientCtx.locale.bind('session-delete');

// a tiny renderer, enough to walk the component tree
const render = (element) => {
  if (element === null || element === undefined || element === false) return null;
  if (Array.isArray(element)) return element.map(render);
  if (typeof element !== 'object') return element;
  const { type, props, children } = element;
  if (typeof type === 'function') return render(type(Object.assign({}, props, { children })));
  return { type, props, children: children.map(render) };
};
const treeText = (node) => {
  if (node === null || node === undefined || node === false) return '';
  if (Array.isArray(node)) return node.map(treeText).join(' ');
  if (typeof node !== 'object') return String(node);
  return treeText(node.children);
};
const collect = (node, predicate, found = []) => {
  if (node === null || node === undefined || node === false) return found;
  if (Array.isArray(node)) {
    for (const item of node) collect(item, predicate, found);
    return found;
  }
  if (typeof node !== 'object') return found;
  if (predicate(node)) found.push(node);
  collect(node.children, predicate, found);
  return found;
};

const footer = reactStub.createElement(slots.get('sidebar.footer.action').component, { t, wide: true });
const footerTree = render(footer);
const glyphs = collect(footerTree, (node) => node.type === 'svg');
assert.equal(glyphs.length, 1, 'the footer renders the shared trash glyph');
assert.equal(glyphs[0].props['data-icon'], 'dsw-icon-trash-outline-regular');
assert.equal(glyphs[0].children[0].props.href, '#dsw-icon-trash-outline-regular');
assert.match(treeText(footerTree), /会话回收站/);
assert.match(treeText(footerTree), /1/, 'the footer shows the recycle-bin count');
assert.equal(footerTree.props['aria-label'], '会话回收站');

// opening the panel from the footer
footerTree.props.onClick();
await new Promise((resolve) => setTimeout(resolve, 30));
const panel = reactStub.createElement(slots.get('shell.overlay').component, { t });
const panelTree = render(panel);
assert.ok(panelTree, 'the panel renders once opened');
const panelText = treeText(panelTree);
assert.match(panelText, /会话回收站/);
assert.match(panelText, /删除的会话会保留 30 天/);
assert.match(panelText, /Old chat/);
assert.match(panelText, /恢复/);
assert.match(panelText, /彻底删除/);
assert.match(panelText, /清空回收站/);
assert.match(panelText, /剩余 29 天/);
assert.match(panelText, /共 1 个会话/);
const dialog = collect(panelTree, (node) => node.props && node.props.role === 'dialog');
assert.equal(dialog.length, 1, 'the panel is a modal dialog');
assert.equal(dialog[0].props['aria-modal'], 'true');
assert.equal(fetches.at(-1).url, 'api/session-trash');
assert.deepEqual(fetches.at(-1).body, { action: 'list' });

// the delete action routes through the delete endpoint and refreshes the bin
const contribution = menus[0];
assert.equal(contribution.id, 'session.delete');
assert.equal(contribution.target, 'session');
const items = contribution.resolve({ sessionId: 's-1' });
assert.equal(items.length, 1);
assert.equal(items[0].children[0].label, '移入回收站');
assert.deepEqual(items[0].children[0].icon, { key: 'session-delete.trash' });
await items[0].children[0].run();
await new Promise((resolve) => setTimeout(resolve, 30));
assert.ok(
  fetches.some((entry) => entry.url === 'api/session-delete' && entry.body.sessionIds[0] === 's-1'),
  'the confirmed action posts to the delete route',
);
assert.deepEqual(toasts.at(-1), { message: '已移入会话回收站', success: true });
assert.deepEqual(contribution.resolve({}).length, 0);
console.log('client ok');

await fs.rm(root, { recursive: true, force: true });
