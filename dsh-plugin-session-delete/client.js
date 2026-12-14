window.__ModuleLoader__.load({
  id: '@local/dsh-plugin-session-delete',
  factory(require) {
    const React = require('react');
    const NS = 'session-delete';
    const DELETE_ROUTE = 'api/session-delete';
    const TRASH_ROUTE = 'api/session-trash';
    // Glyph key of the page-level icon sprite (the same one workspace.delete uses).
    const TRASH_GLYPH = 'dsw-icon-trash-outline-regular';
    const ICON_KEY = 'session-delete.trash';
    const dictionaries = {
      zh: {
        'menu.delete': '删除会话…',
        'menu.confirm': '移入回收站',
        'toast.deleted': '已移入会话回收站',
        'toast.queued': '会话仍在运行，停止后会移入回收站',
        'toast.missing': '没有找到该会话的存储日志',
        'toast.failed': '删除会话失败',
        'toast.restored': '已恢复会话',
        'toast.purged': '已彻底删除',
        'toast.emptied': '回收站已清空',
        'toast.actionFailed': '操作失败',
        'footer.label': '会话回收站',
        'footer.hint': '查看已删除的会话',
        'panel.title': '会话回收站',
        'panel.subtitle': '删除的会话会保留 {days} 天，到期自动清除。',
        'panel.empty': '回收站是空的',
        'panel.loading': '正在读取回收站…',
        'panel.failed': '读取回收站失败',
        'panel.retry': '重试',
        'panel.close': '关闭',
        'panel.restore': '恢复',
        'panel.purge': '彻底删除',
        'panel.purgeConfirm': '确认删除？',
        'panel.emptyAll': '清空回收站',
        'panel.emptyConfirm': '确认清空？',
        'panel.meta': '删除于 {when} · 剩余 {days} 天',
        'panel.count': '共 {count} 个会话',
      },
      en: {
        'menu.delete': 'Delete session...',
        'menu.confirm': 'Move to recycle bin',
        'toast.deleted': 'Session moved to the recycle bin',
        'toast.queued': 'Session still running; it will be moved when it stops',
        'toast.missing': 'No stored log was found for this session',
        'toast.failed': 'Could not delete the session',
        'toast.restored': 'Session restored',
        'toast.purged': 'Permanently deleted',
        'toast.emptied': 'Recycle bin emptied',
        'toast.actionFailed': 'The action failed',
        'footer.label': 'Session recycle bin',
        'footer.hint': 'Review deleted sessions',
        'panel.title': 'Session recycle bin',
        'panel.subtitle': 'Deleted sessions are kept for {days} days and then removed automatically.',
        'panel.empty': 'The recycle bin is empty',
        'panel.loading': 'Reading the recycle bin...',
        'panel.failed': 'Could not read the recycle bin',
        'panel.retry': 'Retry',
        'panel.close': 'Close',
        'panel.restore': 'Restore',
        'panel.purge': 'Delete forever',
        'panel.purgeConfirm': 'Confirm?',
        'panel.emptyAll': 'Empty recycle bin',
        'panel.emptyConfirm': 'Confirm empty?',
        'panel.meta': 'Deleted {when} · {days} days left',
        'panel.count': '{count} sessions',
      },
    };

    // Renders the shared sprite glyph, so the entry matches the built-in
    // workspace.delete icon without depending on another bundle's exports.
    function TrashIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16;
      return React.createElement(
        'svg',
        {
          width: size,
          height: size,
          className: props && props.className,
          'data-icon': TRASH_GLYPH,
          'aria-hidden': 'true',
        },
        React.createElement('use', { href: '#' + TRASH_GLYPH }),
      );
    }

    function postJson(route, body) {
      return fetch(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then((response) => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      });
    }

    function formatWhen(milliseconds) {
      if (typeof milliseconds !== 'number' || !Number.isFinite(milliseconds) || milliseconds <= 0) return '-';
      try {
        return new Date(milliseconds).toLocaleString();
      } catch {
        return '-';
      }
    }

    /**
     * Shared recycle-bin state: the footer button and the panel are separate
     * slot occupants, so the subscription lives outside React.
     */
    function createStore(t, notify) {
      let state = { entries: [], retentionDays: 30, loading: false, failed: false, loaded: false, open: false };
      const listeners = new Set();
      let inflight = false;

      function set(patch) {
        state = Object.assign({}, state, patch);
        for (const listener of listeners) {
          try {
            listener();
          } catch {
            /* a broken subscriber must not break the store */
          }
        }
      }

      async function refresh() {
        if (inflight) return;
        inflight = true;
        set({ loading: true });
        try {
          const payload = await postJson(TRASH_ROUTE, { action: 'list' });
          set({
            entries: payload && Array.isArray(payload.entries) ? payload.entries : [],
            retentionDays:
              payload && typeof payload.retentionDays === 'number' ? payload.retentionDays : state.retentionDays,
            failed: false,
            loaded: true,
          });
        } catch {
          set({ failed: true, loaded: true });
        } finally {
          inflight = false;
          set({ loading: false });
        }
      }

      async function act(body, doneLabel) {
        try {
          await postJson(TRASH_ROUTE, body);
          notify(doneLabel, true);
        } catch {
          notify(t('toast.actionFailed'), false);
        }
        await refresh();
      }

      return {
        get: () => state,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        refresh,
        open() {
          set({ open: true });
          refresh();
        },
        close() {
          set({ open: false });
        },
        restore(entryId) {
          return act({ action: 'restore', entryId }, t('toast.restored'));
        },
        purge(entryId) {
          return act({ action: 'purge', entryId }, t('toast.purged'));
        },
        empty() {
          return act({ action: 'empty' }, t('toast.emptied'));
        },
      };
    }

    let store = null;

    function useStore() {
      const [snapshot, setSnapshot] = React.useState(store.get());
      React.useEffect(() => {
        setSnapshot(store.get());
        return store.subscribe(() => setSnapshot(store.get()));
      }, []);
      return snapshot;
    }

    const BUTTON_STYLE = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 26,
      padding: '0 10px',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 6,
      background: 'transparent',
      color: 'var(--dsw-alias-label-secondary)',
      font: 'inherit',
      fontSize: 12,
      cursor: 'pointer',
    };

    function GhostButton(props) {
      const [hover, setHover] = React.useState(false);
      const danger = !!props.danger;
      const style = Object.assign({}, BUTTON_STYLE, props.style, {
        color: danger ? 'var(--dsw-alias-label-error)' : 'var(--dsw-alias-label-secondary)',
        background: hover
          ? danger
            ? 'var(--dsw-alias-interactive-bg-hover-danger)'
            : 'var(--dsw-alias-interactive-bg-hover)'
          : 'transparent',
      });
      return React.createElement(
        'button',
        {
          type: 'button',
          title: props.hint,
          disabled: !!props.disabled,
          onClick: props.onClick,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          style,
        },
        props.children,
      );
    }

    /** Sidebar footer entry: the recycle bin itself. */
    function FooterAction(props) {
      const t = props.t;
      const state = useStore();
      const [hover, setHover] = React.useState(false);
      const wide = !!props.wide;
      const count = state.entries.length;
      return React.createElement(
        'button',
        {
          type: 'button',
          title: t('footer.hint'),
          'aria-label': t('footer.label'),
          onClick: () => store.open(),
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: wide ? 'flex-start' : 'center',
            gap: 8,
            width: '100%',
            height: 36,
            padding: wide ? '0 10px' : '0',
            border: 'none',
            borderRadius: 8,
            background: hover ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
            color: 'var(--dsw-alias-label-secondary)',
            font: 'inherit',
            fontSize: 13,
            cursor: 'pointer',
          },
        },
        React.createElement(TrashIcon, { size: 16 }),
        wide ? React.createElement('span', { style: { flex: 1, textAlign: 'left' } }, t('footer.label')) : null,
        count > 0
          ? React.createElement(
              'span',
              {
                style: {
                  minWidth: 18,
                  height: 18,
                  padding: '0 4px',
                  borderRadius: 9,
                  background: 'var(--dsw-alias-brand-primary)',
                  color: 'var(--dsw-alias-bg-base)',
                  fontSize: 11,
                  lineHeight: '18px',
                  textAlign: 'center',
                },
              },
              count > 99 ? '99+' : String(count),
            )
          : null,
      );
    }

    function Row(props) {
      const t = props.t;
      const entry = props.entry;
      const confirming = props.confirming;
      return React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 16px',
            borderTop: '1px solid var(--dsw-alias-border-l3)',
          },
        },
        React.createElement(
          'div',
          { style: { flex: 1, minWidth: 0 } },
          React.createElement(
            'div',
            {
              style: {
                fontSize: 13,
                fontWeight: 500,
                color: 'var(--dsw-alias-label-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              },
            },
            entry.title && entry.title !== '' ? entry.title : entry.sessionId,
          ),
          React.createElement(
            'div',
            { style: { marginTop: 2, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' } },
            t('panel.meta', { when: formatWhen(entry.deletedAt), days: String(entry.daysLeft) }),
          ),
        ),
        React.createElement(
          GhostButton,
          { hint: t('panel.restore'), onClick: () => store.restore(entry.entryId) },
          t('panel.restore'),
        ),
        React.createElement(
          GhostButton,
          { hint: t('panel.purge'), danger: true, onClick: () => props.onPurge(entry.entryId) },
          confirming ? t('panel.purgeConfirm') : t('panel.purge'),
        ),
      );
    }

    /** Frame-level overlay panel listing the recycle bin. */
    function TrashPanel(props) {
      const t = props.t;
      const state = useStore();
      const [confirm, setConfirm] = React.useState(null);

      React.useEffect(() => {
        if (!state.open) return undefined;
        const onKey = (event) => {
          if (event.key === 'Escape') store.close();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [state.open]);

      React.useEffect(() => {
        if (confirm === null) return undefined;
        const timer = setTimeout(() => setConfirm(null), 4000);
        return () => clearTimeout(timer);
      }, [confirm]);

      if (!state.open) return null;

      const entries = state.entries;
      const days = String(state.retentionDays);

      let body;
      if (state.failed) {
        body = React.createElement(
          'div',
          { style: { padding: '28px 16px', textAlign: 'center', color: 'var(--dsw-alias-label-tertiary)', fontSize: 13 } },
          t('panel.failed'),
          React.createElement('div', { style: { marginTop: 10 } }, React.createElement(
            GhostButton,
            { hint: t('panel.retry'), onClick: () => store.refresh() },
            t('panel.retry'),
          )),
        );
      } else if (state.loading && !state.loaded) {
        body = React.createElement(
          'div',
          { style: { padding: '28px 16px', textAlign: 'center', color: 'var(--dsw-alias-label-tertiary)', fontSize: 13 } },
          t('panel.loading'),
        );
      } else if (entries.length === 0) {
        body = React.createElement(
          'div',
          { style: { padding: '28px 16px', textAlign: 'center', color: 'var(--dsw-alias-label-tertiary)', fontSize: 13 } },
          t('panel.empty'),
        );
      } else {
        body = entries.map((entry) =>
          React.createElement(Row, {
            key: entry.entryId,
            t,
            entry,
            confirming: confirm === entry.entryId,
            onPurge: (entryId) => {
              if (confirm !== entryId) {
                setConfirm(entryId);
                return;
              }
              setConfirm(null);
              store.purge(entryId);
            },
          }),
        );
      }

      return React.createElement(
        'div',
        {
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0, 0, 0, 0.3)',
          },
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) store.close();
          },
        },
        React.createElement(
          'div',
          {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('panel.title'),
            style: {
              display: 'flex',
              flexDirection: 'column',
              width: 'min(560px, calc(100vw - 48px))',
              maxHeight: 'min(70vh, 640px)',
              overflow: 'hidden',
              borderRadius: 12,
              border: '1px solid var(--dsw-alias-border-l2)',
              background: 'var(--dsw-alias-bg-layer-2)',
              color: 'var(--dsw-alias-label-primary)',
              boxShadow: '0 18px 48px rgba(0, 0, 0, 0.24)',
              font: 'inherit',
            },
          },
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px 10px' } },
            React.createElement(
              'div',
              { style: { flex: 1, minWidth: 0 } },
              React.createElement(
                'div',
                { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600 } },
                React.createElement(TrashIcon, { size: 16 }),
                t('panel.title'),
              ),
              React.createElement(
                'div',
                { style: { marginTop: 4, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' } },
                t('panel.subtitle', { days }),
              ),
            ),
            React.createElement(
              GhostButton,
              { hint: t('panel.close'), onClick: () => store.close() },
              t('panel.close'),
            ),
          ),
          React.createElement(
            'div',
            { style: { flex: 1, overflowY: 'auto', minHeight: 120 } },
            body,
          ),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '10px 16px',
                borderTop: '1px solid var(--dsw-alias-border-l2)',
                fontSize: 12,
                color: 'var(--dsw-alias-label-tertiary)',
              },
            },
            t('panel.count', { count: String(entries.length) }),
            React.createElement(
              GhostButton,
              {
                hint: t('panel.emptyAll'),
                danger: true,
                disabled: entries.length === 0,
                onClick: () => {
                  if (confirm !== 'empty') {
                    setConfirm('empty');
                    return;
                  }
                  setConfirm(null);
                  store.empty();
                },
              },
              confirm === 'empty' ? t('panel.emptyConfirm') : t('panel.emptyAll'),
            ),
          ),
        ),
      );
    }

    return {
      inject: ['contextMenus', 'locale', 'slots'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'session-delete: locale');
        const t = ctx.locale.bind(NS);
        const notify = (message, success) => ctx.contextMenus.notify(message, success === true);
        store = createStore(t, notify);

        // One failed contribution must not take the rest of the plugin down with it,
        // so each slot is registered defensively and reported to the console.
        function contribute(name, options, component) {
          try {
            ctx.slots.inject(name, function* () {
              yield ctx.slots.register(options, component);
            });
          } catch (error) {
            console.error('[session-delete] could not contribute to ' + name, error);
          }
        }

        contribute('contextMenu.icon', { name: 'contextMenu.icon', key: ICON_KEY }, TrashIcon);
        contribute(
          'sidebar.footer.action',
          { name: 'sidebar.footer.action', id: 'session-delete.bin', locale: NS, order: 600 },
          FooterAction,
        );
        contribute('shell.overlay', { name: 'shell.overlay', id: 'session-delete.panel', locale: NS }, TrashPanel);

        async function deleteSession(sessionId) {
          let payload;
          try {
            payload = await postJson(DELETE_ROUTE, { sessionIds: [sessionId] });
          } catch {
            notify(t('toast.failed'), false);
            return;
          }
          const first = payload && Array.isArray(payload.results) ? payload.results[0] : undefined;
          const status = first ? first.status : undefined;
          if (status === 'trashed') notify(t('toast.deleted'), true);
          else if (status === 'active') notify(t('toast.queued'), false);
          else if (status === 'missing') notify(t('toast.missing'), false);
          else notify(t('toast.failed'), false);
          await store.refresh();
        }

        ctx.effect(
          () =>
            ctx.contextMenus.register({
              id: 'session.delete',
              target: 'session',
              order: 900,
              observe: () => [ctx.locale],
              resolve: (target) => {
                const sessionId = target && target.sessionId;
                if (typeof sessionId !== 'string' || sessionId === '') return [];
                return [
                  {
                    id: 'delete',
                    label: t('menu.delete'),
                    danger: true,
                    separatorBefore: true,
                    icon: { key: ICON_KEY },
                    children: [
                      {
                        id: 'delete-confirm',
                        label: t('menu.confirm'),
                        danger: true,
                        icon: { key: ICON_KEY },
                        failureLabel: t('toast.failed'),
                        run: () => deleteSession(sessionId),
                      },
                    ],
                  },
                ];
              },
            }),
          'session-delete: menu',
        );

        ctx.effect(() => {
          store.refresh();
          return () => store.close();
        }, 'session-delete: initial trash list');
      },
    };
  },
});
