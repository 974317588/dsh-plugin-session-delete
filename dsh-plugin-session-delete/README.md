# Session delete (@local/dsh-plugin-session-delete)

Adds a **Delete session** action to the sidebar session right-click menu, backed by a
**30-day recycle bin** shown at the bottom of the sidebar.

## Usage

1. Right-click a session row in the sidebar (or use the row's ... button).
2. Choose **Delete session...** (trash glyph), then **Move to recycle bin** in the submenu.
3. The row disappears, the log lands in the recycle bin, and a toast reports the result.
4. The trash button in the sidebar footer shows how many sessions are waiting. Click it to
   list them: **Restore** puts one back, **Delete forever** removes one, **Empty recycle bin**
   clears the lot. Both destructive buttons ask for a second click.

Everything is kept for 30 days. Expired entries are removed automatically when the plugin
starts and whenever the recycle bin is opened or changed.

The action carries the product's own trash glyph: the entry publishes
`icon: { key: 'session-delete.trash' }` and registers a component for the
`contextMenu.icon` slot that renders the `dsw-icon-trash-outline-regular` sprite symbol,
so it matches the built-in `workspace.delete` entry pixel for pixel. The footer button and
the panel header reuse the same glyph.

## Layout

```
$DSH_HOME/sessions/<workspace-slug>/session-<id>/session.v4.jsonl.zstd   live session
$DSH_HOME/session-trash/<entryId>/meta.json                             recycle-bin entry
$DSH_HOME/session-trash/<entryId>/data/                                 the moved session dir
```

`session-trash` sits *beside* the Sessions root, not inside it, so the persistence layer
never lists a trashed session. `meta.json` records `sessionId`, `title`, `cwd`, `slug`,
`dirName`, `sessionsRoot`, `deletedAt` and `expiresAt`, which is everything a restore needs.

## What it does

The Host half registers two routes on the authenticated connection channel:

- `POST /api/session-delete` `{ sessionIds: [...] }` - move sessions to the recycle bin.
- `POST /api/session-trash` `{ action: 'list' | 'restore' | 'purge' | 'empty', entryId? }`.

For each id, deletion:

1. refuses to unload a live session (`ctx.sessions.get(id)` is defined) and queues it instead;
2. resolves the stored artifact through `ctx.sessionPersistence.stat(id).location.path`;
3. moves the whole `session-<id>` directory into the recycle bin and writes `meta.json`
   (a rename, with a copy+delete fallback across volumes);
4. emits `api-session/removed` so open pages drop the row.

A restore moves the directory back and emits `api-session/added` with a fresh summary, so the
row reappears without a reload. A queued live session is moved when the store emits
`session/disposed`, after a short settle delay so the persistence write handle has closed.
Queueing is in-memory: a queued session that survives a restart is simply stored again and can
be deleted normally.

## Limitations

- A permanently deleted session is gone; the recycle bin only protects the 30 days before that.
- Only the session directory under the Sessions root is moved or removed. Workspace membership,
  the projection cache, and attachments elsewhere under `$DSH_HOME` are left untouched.
- The open session cannot be unloaded by a plugin, so it is moved only after it stops.
- The restore emits a summary for the page that performed it; other open pages pick the row up
  on their next session-list refresh.
