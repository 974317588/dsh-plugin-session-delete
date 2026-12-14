/**
 * Host half of the session-delete bundle: a 30-day recycle bin for Sessions.
 *
 * DSH has no Session-deletion API, so this plugin works on the stored artifact
 * that `sessionPersistence.stat(id).location.path` points at. Deletion is no
 * longer destructive: the whole per-Session directory (`<sessions>/<slug>/session-<id>/`)
 * is moved into a trash root beside the Sessions root and described by a
 * `meta.json` entry, so the entry can be restored bit-for-bit until it expires.
 * Expiry is `RETENTION_MS` (30 days) after deletion; expired entries are purged
 * on plugin start and on every trash request. A Session that is still live owns
 * its log through the persistence write handle, so it is queued and trashed once
 * the store reports `session/disposed`.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export const inject = ['connection', 'sessions', 'sessionPersistence'];

const ROUTE = '/api/session-delete';
const TRASH_ROUTE = '/api/session-trash';
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_IDS = 200;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const DISPOSAL_SETTLE_MS = 1500;
const NO_STORE = { 'cache-control': 'no-store' };

function parseIds(payload) {
  const raw = payload && typeof payload === 'object' ? payload.sessionIds : undefined;
  const list = typeof raw === 'string' ? [raw] : Array.isArray(raw) ? raw : [];
  const ids = [];
  for (const value of list.slice(0, MAX_IDS)) {
    if (typeof value === 'string' && ID_PATTERN.test(value) && !ids.includes(value)) ids.push(value);
  }
  return ids;
}

/** Split one stored artifact path into the parts a restore needs. */
function layoutOf(file) {
  const sessionDir = path.dirname(file);
  const slug = path.basename(path.dirname(sessionDir));
  const sessionsRoot = path.dirname(path.dirname(sessionDir));
  return { sessionDir, slug, sessionsRoot };
}

/** The trash root sits beside the Sessions root, so persistence never lists it. */
function trashRootOf(sessionsRoot) {
  return path.join(path.dirname(sessionsRoot), 'session-trash');
}

async function moveDir(from, to) {
  try {
    await fs.rename(from, to);
    return;
  } catch (error) {
    if (!error || error.code !== 'EXDEV') throw error;
    await fs.cp(from, to, { recursive: true, force: true });
    await fs.rm(from, { recursive: true, force: true });
  }
}

export function apply(ctx) {
  const pending = new Set();
  const timers = new Set();
  let cachedTrashRoot;

  const warn = (message, error) => {
    const logger = ctx.logger;
    if (logger && typeof logger.warn === 'function') logger.warn(`session-delete: ${message}`, error);
  };

  const isLive = (id) => ctx.sessions.get(id) !== undefined;

  async function trashRoot() {
    if (cachedTrashRoot !== undefined) return cachedTrashRoot;
    const candidates = [];
    try {
      const snapshots = await ctx.sessionPersistence.list();
      for (const snapshot of snapshots) {
        const file = snapshot && snapshot.location && snapshot.location.path;
        if (typeof file === 'string' && file !== '') candidates.push(layoutOf(file).sessionsRoot);
      }
    } catch (error) {
      warn('could not read the stored Session list', error);
    }
    const home = process.env.DSH_HOME;
    if (candidates.length === 0 && typeof home === 'string' && home !== '') candidates.push(path.join(home, 'sessions'));
    if (candidates.length === 0) throw new Error('the Sessions root is unknown: no stored Session and no DSH_HOME');
    cachedTrashRoot = trashRootOf(candidates[0]);
    return cachedTrashRoot;
  }

  async function readTitle(id) {
    const query = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined;
    if (!query || typeof query.readTitle !== 'function') return undefined;
    try {
      const snapshot = await query.readTitle(id);
      return snapshot && typeof snapshot.title === 'string' ? snapshot.title : undefined;
    } catch {
      return undefined;
    }
  }

  async function readEntry(root, entryId) {
    const entryDir = path.join(root, entryId);
    const raw = await fs.readFile(path.join(entryDir, 'meta.json'), 'utf8');
    const meta = JSON.parse(raw);
    if (!meta || typeof meta !== 'object' || typeof meta.sessionId !== 'string') throw new Error(`trash entry ${entryId} is malformed`);
    return { entryDir, meta };
  }

  async function entryIds(root) {
    let names;
    try {
      names = await fs.readdir(root);
    } catch {
      return [];
    }
    return names.filter((name) => ID_PATTERN.test(name));
  }

  async function purgeEntry(root, entryId) {
    await fs.rm(path.join(root, entryId), { recursive: true, force: true });
  }

  /** Drop every entry past its retention deadline; run on start and on each trash request. */
  async function purgeExpired() {
    const root = await trashRoot();
    const now = Date.now();
    let purged = 0;
    for (const entryId of await entryIds(root)) {
      try {
        const { meta } = await readEntry(root, entryId);
        const expiresAt = typeof meta.expiresAt === 'number' ? meta.expiresAt : meta.deletedAt + RETENTION_MS;
        if (expiresAt > now) continue;
        await purgeEntry(root, entryId);
        purged += 1;
      } catch (error) {
        warn(`could not expire trash entry ${entryId}`, error);
      }
    }
    return purged;
  }

  async function listTrash() {
    await purgeExpired().catch((error) => warn('retention sweep failed', error));
    const root = await trashRoot();
    const now = Date.now();
    const entries = [];
    for (const entryId of await entryIds(root)) {
      try {
        const { meta } = await readEntry(root, entryId);
        const expiresAt = typeof meta.expiresAt === 'number' ? meta.expiresAt : meta.deletedAt + RETENTION_MS;
        entries.push({
          entryId,
          sessionId: meta.sessionId,
          title: typeof meta.title === 'string' ? meta.title : undefined,
          cwd: typeof meta.cwd === 'string' ? meta.cwd : undefined,
          deletedAt: typeof meta.deletedAt === 'number' ? meta.deletedAt : 0,
          expiresAt,
          daysLeft: Math.max(0, Math.ceil((expiresAt - now) / DAY_MS)),
        });
      } catch (error) {
        warn(`could not read trash entry ${entryId}`, error);
      }
    }
    entries.sort((left, right) => right.deletedAt - left.deletedAt);
    return { entries, retentionDays: RETENTION_DAYS };
  }

  async function trashSession(id) {
    const snapshot = await ctx.sessionPersistence.stat(id);
    const file = snapshot && snapshot.location && snapshot.location.path;
    if (typeof file !== 'string' || file === '') return { status: 'missing' };
    const { sessionDir, slug, sessionsRoot } = layoutOf(file);
    // A recorded path is not proof the directory still exists: a purged or
    // externally removed Session reports itself as missing instead of failing.
    try {
      await fs.access(sessionDir);
    } catch {
      return { status: 'missing' };
    }
    const root = trashRootOf(sessionsRoot);
    const title = await readTitle(id);
    const header = snapshot.header || {};
    const entryId = `t${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
    const entryDir = path.join(root, entryId);
    await fs.mkdir(entryDir, { recursive: true });
    const dataDir = path.join(entryDir, 'data');
    try {
      await moveDir(sessionDir, dataDir);
    } catch (error) {
      await fs.rm(entryDir, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
    const deletedAt = Date.now();
    const meta = {
      entryId,
      sessionId: id,
      title,
      cwd: typeof header.cwd === 'string' ? header.cwd : undefined,
      createdAt: typeof header.createdAt === 'number' ? header.createdAt : undefined,
      sessionsRoot,
      slug,
      dirName: path.basename(sessionDir),
      deletedAt,
      expiresAt: deletedAt + RETENTION_MS,
    };
    try {
      await fs.writeFile(path.join(entryDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    } catch (error) {
      await moveDir(dataDir, sessionDir).catch(() => {});
      await fs.rm(entryDir, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
    ctx.emit('api-session/removed', id);
    return { status: 'trashed', entryId };
  }

  function queue(id) {
    pending.add(id);
    return 'active';
  }

  async function restoreEntry(entryId) {
    const root = await trashRoot();
    const { entryDir, meta } = await readEntry(root, entryId);
    const sessionsRoot = typeof meta.sessionsRoot === 'string' ? meta.sessionsRoot : path.dirname(root);
    const dirName = typeof meta.dirName === 'string' ? meta.dirName : `session-${meta.sessionId}`;
    const slug = typeof meta.slug === 'string' ? meta.slug : '';
    const destination = path.join(sessionsRoot, slug, dirName);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.rm(destination, { recursive: true, force: true });
    await moveDir(path.join(entryDir, 'data'), destination);
    await fs.rm(entryDir, { recursive: true, force: true });
    const summary = {
      sessionId: meta.sessionId,
      updatedAt: typeof meta.createdAt === 'number' ? meta.createdAt : meta.deletedAt,
      agentAvailable: false,
      running: false,
      blank: false,
      formatStatus: 'current',
      ...(typeof meta.cwd === 'string' ? { cwd: meta.cwd } : {}),
    };
    ctx.emit('api-session/added', summary);
    return { status: 'restored', sessionId: meta.sessionId };
  }

  async function handleDelete(request) {
    let payload;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: 'bad-request' }, { status: 400 });
    }
    const ids = parseIds(payload);
    if (ids.length === 0) return Response.json({ error: 'no-session-id' }, { status: 400 });
    const results = [];
    for (const id of ids) {
      try {
        if (isLive(id)) {
          results.push({ id, status: queue(id) });
          continue;
        }
        const outcome = await trashSession(id);
        results.push({ id, ...outcome });
      } catch (error) {
        warn(`could not trash ${id}`, error);
        results.push({ id, status: 'failed', reason: error instanceof Error ? error.message : String(error) });
      }
    }
    return Response.json({ results }, { headers: NO_STORE });
  }

  async function handleTrash(request) {
    let payload;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: 'bad-request' }, { status: 400 });
    }
    const action = payload && typeof payload.action === 'string' ? payload.action : 'list';
    const rawId = payload && typeof payload.entryId === 'string' ? payload.entryId : '';
    const entryId = ID_PATTERN.test(rawId) ? rawId : undefined;
    try {
      if (action === 'list') {
        return Response.json(await listTrash(), { headers: NO_STORE });
      }
      if (action === 'restore') {
        if (entryId === undefined) return Response.json({ error: 'bad-entry-id' }, { status: 400 });
        return Response.json(await restoreEntry(entryId), { headers: NO_STORE });
      }
      if (action === 'purge') {
        if (entryId === undefined) return Response.json({ error: 'bad-entry-id' }, { status: 400 });
        const root = await trashRoot();
        await purgeEntry(root, entryId);
        return Response.json({ status: 'purged', entryId }, { headers: NO_STORE });
      }
      if (action === 'empty') {
        const root = await trashRoot();
        const ids = await entryIds(root);
        for (const id of ids) await purgeEntry(root, id);
        return Response.json({ status: 'emptied', count: ids.length }, { headers: NO_STORE });
      }
      return Response.json({ error: 'unknown-action' }, { status: 400 });
    } catch (error) {
      warn(`trash action ${action} failed`, error);
      return Response.json(
        { error: 'failed', reason: error instanceof Error ? error.message : String(error) },
        { status: 500, headers: NO_STORE },
      );
    }
  }

  ctx.effect(
    () => ctx.connection.fetch.register({ path: ROUTE, methods: ['POST'], requestBody: 'buffered', fetch: handleDelete }),
    'session-delete: delete route',
  );

  ctx.effect(
    () => ctx.connection.fetch.register({ path: TRASH_ROUTE, methods: ['POST'], requestBody: 'buffered', fetch: handleTrash }),
    'session-delete: trash route',
  );

  ctx.on('session/disposed', (session) => {
    const id = session && session.id;
    if (typeof id !== 'string' || !pending.delete(id)) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      trashSession(id).catch((error) => warn(`deferred trash failed for ${id}`, error));
    }, DISPOSAL_SETTLE_MS);
    timers.add(timer);
  });

  ctx.effect(() => {
    purgeExpired().catch((error) => warn('retention sweep failed at start', error));
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      pending.clear();
    };
  }, 'session-delete: retention sweep');
}
