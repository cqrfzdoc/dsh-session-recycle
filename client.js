/**
 * Browser half of the session recycle bin.
 *
 * Registers a trash button on every Session row (plus the same action in the
 * row's "..." menu), a recycle-bin button above Settings in the sidebar foot,
 * and the frame-wide dialog that lists trashed Sessions. The Host half owns
 * the data; this module only translates clicks into its routes.
 */
window.__ModuleLoader__.load({
  id: '@local/session-recycle',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } = React

    const NS = 'sessionRecycle'
    const API = '/session-recycle'
    const CLIENT_HEADER = { 'x-dsh-session-recycle': '1' }

    const EN = {
      'unit.one': 'session',
      'unit.many': 'sessions',
      'actions.open': 'Recycle bin',
      'actions.delete': 'Move to recycle bin',
      'actions.close': 'Close',
      'panel.title': 'Recycle bin',
      'panel.subtitle': 'Deleted and archived sessions stay here until you restore them or delete them permanently.',
      'panel.count': '{n} {unit}',
      'panel.loading': 'Loading…',
      'panel.empty': 'The recycle bin is empty.',
      'panel.emptyHint': 'Sessions you delete here, or archive from a workspace, show up in this list.',
      'panel.error': 'Could not read the recycle bin: {message}',
      'panel.retry': 'Retry',
      'panel.refresh': 'Refresh',
      'panel.close': 'Close',
      'panel.clear': 'Empty recycle bin',
      'panel.untitled': 'Untitled session',
      'panel.created': 'Created {time}',
      'item.restore': 'Restore',
      'item.purge': 'Delete permanently',
      'confirm.cancel': 'Cancel',
      'confirm.trash.title': 'Move a running session to the recycle bin?',
      'confirm.trash.desc': '“{title}” still has work in progress. Moving it stops that work; you can restore it from the recycle bin afterwards.',
      'confirm.trash.action': 'Stop and move',
      'confirm.purge.title': 'Delete permanently?',
      'confirm.purge.desc': '“{title}” will be erased from disk together with any subagent transcripts it owns. This cannot be undone.',
      'confirm.purge.action': 'Delete permanently',
      'confirm.purge.live': 'This session is still loaded in the running app. After permanent deletion it keeps showing its current content until you restart or reload, and further messages in it are not saved.',
      'confirm.clear.title': 'Empty the recycle bin?',
      'confirm.clear.descAll': '{n} {unit} will be erased from disk together with any subagent transcripts they own. This cannot be undone.',
      'confirm.clear.action': 'Delete all',
      'toast.trashed': 'Moved to the recycle bin.',
      'toast.restored': 'Restored “{title}”.',
      'toast.purged': 'Deleted permanently.',
      'toast.purgedPartial': 'Deleted {done} {unit}; {failed} could not be erased.',
      'toast.openBin': 'Open recycle bin',
      'toast.failed': 'Action failed: {message}',
      'error.locked': 'The session log is locked by another process, so nothing was deleted. Restart DeepSeek Harness and try again.',
      'error.activity': 'The session has work in progress.',
      'error.unknownSession': 'This session no longer exists.',
      'error.layout': 'The stored session log has an unexpected layout, so nothing was deleted.',
      'error.forbidden': 'The request was rejected by the Host.',
      'error.network': 'The Host did not answer.',
    }

    const ZH = {
      'unit.one': '个会话',
      'unit.many': '个会话',
      'actions.open': '回收站',
      'actions.delete': '移到回收站',
      'actions.close': '关闭',
      'panel.title': '回收站',
      'panel.subtitle': '删除或归档的会话会保留在这里，可以还原，也可以彻底删除。',
      'panel.count': '{n} {unit}',
      'panel.loading': '正在加载…',
      'panel.empty': '回收站是空的。',
      'panel.emptyHint': '在这里删除的会话，或从工作区归档的会话，都会出现在这个列表里。',
      'panel.error': '无法读取回收站：{message}',
      'panel.retry': '重试',
      'panel.refresh': '刷新',
      'panel.close': '关闭',
      'panel.clear': '清空回收站',
      'panel.untitled': '未命名会话',
      'panel.created': '创建于 {time}',
      'item.restore': '还原',
      'item.purge': '彻底删除',
      'confirm.cancel': '取消',
      'confirm.trash.title': '把正在运行的会话移到回收站？',
      'confirm.trash.desc': '“{title}”还有进行中的工作。移动会先停止它，之后仍可以从回收站还原。',
      'confirm.trash.action': '停止并移到回收站',
      'confirm.purge.title': '彻底删除会话？',
      'confirm.purge.desc': '“{title}”及其子代理记录会从磁盘上被删除，且无法恢复。',
      'confirm.purge.action': '彻底删除',
      'confirm.purge.live': '该会话仍被应用加载。彻底删除后，它会显示当前内容直到重启或刷新页面；在其中继续对话不会被保存。',
      'confirm.clear.title': '清空回收站？',
      'confirm.clear.descAll': '{n} {unit}及其子代理记录将从磁盘上被删除，且无法恢复。',
      'confirm.clear.action': '全部删除',
      'toast.trashed': '已移到回收站。',
      'toast.restored': '已还原“{title}”。',
      'toast.purged': '已彻底删除。',
      'toast.purgedPartial': '已删除 {done} {unit}；{failed} 个未能删除。',
      'toast.openBin': '打开回收站',
      'toast.failed': '操作失败：{message}',
      'error.locked': '会话日志被其他进程占用，未删除任何文件。请重启 DeepSeek Harness 后再试。',
      'error.activity': '该会话还有进行中的工作。',
      'error.unknownSession': '该会话已不存在。',
      'error.layout': '存储的会话日志布局不符合预期，未删除任何文件。',
      'error.forbidden': '请求被 Host 拒绝。',
      'error.network': 'Host 没有响应。',
    }

    const CSS = `
.dsr-footer-btn {
  display: flex; align-items: center; gap: 8px;
  box-sizing: border-box; width: 100%; height: 30px; margin: 0; padding: 0 8px;
  border: none; border-radius: var(--dsw-radius-xs, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 13px; line-height: 1; text-align: left;
  cursor: pointer; transition: background .12s ease, color .12s ease;
}
.dsr-footer-btn--rail { width: 32px; height: 32px; justify-content: center; padding: 0; }
@media (hover: hover) {
  .dsr-footer-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
}
.dsr-footer-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsr-footer-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dsr-row-btn {
  display: inline-flex; align-items: center; justify-content: center;
  box-sizing: border-box; width: 24px; height: 24px; margin: -4px; padding: 0;
  border: none; border-radius: var(--dsw-radius-xs, 6px);
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
}
@media (hover: hover) {
  .dsr-row-btn:hover { color: var(--dsw-alias-label-primary); }
}
.dsr-row-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.dsr-row-btn:disabled { cursor: progress; opacity: .5; }

.dsr-menu-item {
  display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 100%;
  padding: 6px 10px; border: none; border-radius: var(--dsw-radius-xs, 6px);
  background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; text-align: left; cursor: pointer;
}
@media (hover: hover) {
  .dsr-menu-item:hover { background: var(--dsw-alias-bg-layer-2); }
}
.dsr-menu-item:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }

.dsr-backdrop {
  position: fixed; inset: 0; z-index: 120; display: flex;
  align-items: center; justify-content: center; padding: 24px;
  background: rgba(0, 0, 0, .35);
}
.dsr-dialog {
  display: flex; flex-direction: column;
  box-sizing: border-box; width: min(560px, 100%); max-height: min(70vh, 720px);
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary);
  box-shadow: 0 18px 48px rgba(0, 0, 0, .28); outline: none;
}
.dsr-dialog--confirm { width: min(420px, 100%); max-height: none; }
.dsr-head { display: flex; align-items: flex-start; gap: 12px; padding: 16px 16px 8px; }
.dsr-head-text { flex: 1; min-width: 0; }
.dsr-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 22px; }
.dsr-subtitle { margin: 4px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsr-note { margin: 8px 16px 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsr-close {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; border: none; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
}
@media (hover: hover) { .dsr-close:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); } }
.dsr-body { flex: 1; min-height: 90px; overflow: auto; padding: 0 8px 8px; }
.dsr-body--busy { opacity: .6; }
.dsr-body--plain { display: flex; align-items: center; justify-content: center; padding: 24px 16px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.dsr-hint { margin-top: 4px; font-size: 12px; }
.dsr-error { margin: 8px 16px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.dsr-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.dsr-item { display: flex; align-items: center; gap: 12px; padding: 8px 8px; border-radius: 8px; }
@media (hover: hover) { .dsr-item:hover { background: var(--dsw-alias-bg-layer-2); } }
.dsr-item-main { flex: 1; min-width: 0; }
.dsr-item-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; }
.dsr-item-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsr-item-actions { flex: none; display: flex; gap: 6px; }
.dsr-btn {
  display: inline-flex; align-items: center; box-sizing: border-box;
  height: 26px; padding: 0 10px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1); background: transparent;
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer;
}
@media (hover: hover) { .dsr-btn:hover { background: var(--dsw-alias-bg-layer-2); } }
.dsr-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsr-btn:disabled { cursor: not-allowed; opacity: .45; }
.dsr-btn--danger { color: var(--dsw-alias-state-error-primary); }
.dsr-btn-icon { margin-right: 6px; }
.dsr-foot {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 10px 16px; border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsr-foot-right { display: flex; gap: 8px; }
.dsr-foot-left { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--dsw-alias-label-secondary); }

.dsr-toast {
  position: fixed; right: 20px; bottom: 20px; z-index: 140;
  display: flex; align-items: center; gap: 12px; max-width: min(420px, calc(100vw - 40px));
  padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary);
  box-shadow: 0 12px 32px rgba(0, 0, 0, .22); font-size: 13px; line-height: 18px;
}
.dsr-toast--error { border-color: var(--dsw-alias-state-error-primary); }
.dsr-toast-text { flex: 1; min-width: 0; }
.dsr-toast-action {
  flex: none; padding: 2px 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1);
  background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer;
}
@media (hover: hover) { .dsr-toast-action:hover { background: var(--dsw-alias-bg-layer-2); } }
`

    /**
     * Create one tiny observable read through React's external-store hook.
     * @param initial - the first snapshot.
     * @returns getter, setter, and subscribe.
     */
    function createStore(initial) {
      let state = initial
      const listeners = new Set()
      return {
        get: () => state,
        set: (next) => {
          const value = typeof next === 'function' ? next(state) : next
          if (Object.is(value, state)) return
          state = value
          for (const listener of [...listeners]) listener()
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    /**
     * Call one Host route.
     * @param path - route tail below the plugin prefix.
     * @param body - JSON body; omission makes the call a GET.
     * @returns the parsed Host answer.
     */
    async function callHost(path, body) {
      const init = { method: body === undefined ? 'GET' : 'POST', headers: { ...CLIENT_HEADER }, credentials: 'same-origin' }
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      let response
      try {
        response = await fetch(`${API}/${path}`, init)
      } catch (error) {
        const failure = new Error('network')
        failure.code = 'network'
        failure.detail = error instanceof Error ? error.message : String(error)
        throw failure
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (payload === null || typeof payload !== 'object') {
        throw new Error(`HTTP ${response.status}`)
      }
      if (!response.ok) {
        const failure = new Error(typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`)
        failure.code = typeof payload.code === 'string' ? payload.code : 'failed'
        throw failure
      }
      return payload
    }

    function IconTrash({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false,
      },
      h('path', { d: 'M2.75 4.25h10.5' }),
      h('path', { d: 'M6.25 4.25V3.1c0-.47.38-.85.85-.85h1.8c.47 0 .85.38.85.85v1.15' }),
      h('path', { d: 'M4.1 4.25l.55 8.2c.04.62.55 1.11 1.18 1.11h4.34c.63 0 1.14-.49 1.18-1.11l.55-8.2' }),
      h('path', { d: 'M6.6 6.9v4.2M9.4 6.9v4.2' }))
    }

    /** The recycle-bin glyph: a can with a restore arc, distinct from the row's trash. */
    function IconBin({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false,
      },
      h('path', { d: 'M3 4.6h7.6' }),
      h('path', { d: 'M5.5 4.6V3.4c0-.44.36-.8.8-.8h1.2c.44 0 .8.36.8.8v1.2' }),
      h('path', { d: 'M4.1 4.6l.5 6.4c.05.62.56 1.1 1.18 1.1h3.04c.62 0 1.13-.48 1.18-1.1l.24-3.1' }),
      h('path', { d: 'M12.4 8.9a2.6 2.6 0 1 1-1.2-2.2' }),
      h('path', { d: 'M12.6 5.4v2.1h-2.1' }))
    }

    function IconRestore({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false,
      },
      h('path', { d: 'M3 8a5 5 0 1 0 1.6-3.7' }),
      h('path', { d: 'M3 2.6V5.4h2.8' }))
    }

    function IconClose({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
        'aria-hidden': true, focusable: false,
      },
      h('path', { d: 'M4 4l8 8M12 4l-8 8' }))
    }

    function messageOf(error) {
      return error instanceof Error && typeof error.message === 'string' ? error.message : String(error)
    }

    /**
     * Localized text for one Host failure code.
     * @param t - the namespace translate seat.
     * @param code - the Host code.
     * @param fallback - the Host message, used when the code is unknown.
     * @returns the text to show.
     */
    function failureText(t, code, fallback) {
      switch (code) {
        case 'in-use':
        case 'locked': return t('error.locked')
        case 'activity': return t('error.activity')
        case 'unknown-session': return t('error.unknownSession')
        case 'layout': return t('error.layout')
        case 'forbidden': return t('error.forbidden')
        case 'network': return t('error.network')
        default: return typeof fallback === 'string' && fallback.length > 0 ? fallback : t('error.network')
      }
    }

    /**
     * Choose the count unit for one number.
     * @param n - the count.
     * @param t - the translate seat.
     * @returns the localized unit noun.
     */
    function unitOf(n, t) {
      return t(n === 1 ? 'unit.one' : 'unit.many')
    }

    /**
     * Format a creation instant for the row meta line.
     * @param value - epoch milliseconds, or null.
     * @returns the localized date, or an empty string.
     */
    function formatTime(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return ''
      try {
        return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      } catch {
        return new Date(value).toLocaleString()
      }
    }

    /**
     * Display title for one trashed row.
     * @param item - one listing row.
     * @param t - the translate seat.
     * @returns the title or a readable fallback.
     */
    function itemTitle(item, t) {
      if (typeof item.title === 'string' && item.title.length > 0) return item.title
      if (typeof item.cwd === 'string' && item.cwd.length > 0) {
        const parts = item.cwd.split(/[\\/]/).filter(Boolean)
        if (parts.length > 0) return parts[parts.length - 1]
      }
      return t('panel.untitled')
    }

    /** @returns the meta line content for one trashed row. */
    function itemMeta(item, t) {
      const parts = []
      const source = typeof item.workspaceTitle === 'string' && item.workspaceTitle.length > 0
        ? item.workspaceTitle
        : item.cwd
      if (typeof source === 'string' && source.length > 0) parts.push(source)
      const time = formatTime(item.createdAt)
      if (time.length > 0) parts.push(t('panel.created', { time }))
      return parts.join(' · ')
    }

    /**
     * Publish a transient notice.
     * @param store - the shared plugin store.
     * @param tone - success or error styling.
     * @param text - the notice text.
     * @param action - optional inline action.
     */
    function pushToast(store, tone, text, action) {
      store.set(current => ({
        ...current,
        toast: { id: (current.toast?.id ?? 0) + 1, tone, text, action: action ?? null },
      }))
    }

    /** Ask an open panel to reload its rows. */
    function bump(store) {
      store.set(current => ({ ...current, revision: current.revision + 1 }))
    }

    /** @returns the action that opens the recycle-bin panel. */
    function openBinAction(store, t) {
      return {
        label: t('toast.openBin'),
        run: () => { store.set(current => ({ ...current, open: true })) },
      }
    }

    /**
     * Move one Session to the trash, asking first when its work must be stopped.
     * @param store - the shared plugin store.
     * @param t - the translate seat.
     * @param sessionId - the Session to move.
     * @param displayTitle - the row title used in the confirmation.
     */
    async function moveToTrash(store, t, sessionId, displayTitle) {
      try {
        const result = await callHost('trash', { sessionId })
        if (result.ok === true) {
          pushToast(store, 'success', t('toast.trashed'), openBinAction(store, t))
          bump(store)
          return
        }
        if (result.code === 'activity') {
          store.set(current => ({
            ...current,
            confirm: { kind: 'trash', sessionIds: [sessionId], title: displayTitle },
          }))
          return
        }
        pushToast(store, 'error', t('toast.failed', { message: failureText(t, result.code, result.error) }))
      } catch (error) {
        pushToast(store, 'error', t('toast.failed', { message: failureText(t, error?.code, messageOf(error)) }))
      }
    }

    /**
     * Keep keyboard focus inside one open dialog and restore it on close.
     * @param ref - the dialog element ref.
     */
    function useDialogFocus(ref) {
      useEffect(() => {
        const node = ref.current
        const previous = document.activeElement
        if (node !== null) node.focus()
        return () => {
          if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
        }
      }, [ref])

      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key !== 'Tab') return
          const node = ref.current
          if (node === null) return
          const focusable = Array.from(node.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
            .filter(element => !element.hasAttribute('disabled'))
          if (focusable.length === 0) {
            event.preventDefault()
            node.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || active === node)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => { document.removeEventListener('keydown', onKeyDown) }
      }, [ref])
    }

    /**
     * The sidebar-footer recycle-bin button.
     * @param props - owner share (`wide`), locale seat, and the shared store.
     * @returns the button.
     */
    function FooterButton({ wide, t, store }) {
      const state = useSyncExternalStore(store.subscribe, store.get)
      const label = t('actions.open')
      return h(Fragment, null,
        h('style', { key: 'style' }, CSS),
        h('button', {
          key: 'button',
          type: 'button',
          className: `dsr-footer-btn${wide ? '' : ' dsr-footer-btn--rail'}`,
          'aria-label': label,
          title: label,
          'aria-haspopup': 'dialog',
          'aria-expanded': state.open ? 'true' : 'false',
          onClick: () => { store.set(current => ({ ...current, open: !current.open })) },
        },
        h(IconBin, { size: 16 }),
        wide ? h('span', { className: 'dsr-footer-label' }, label) : null))
    }

    /**
     * The hover trash button on one Session row.
     * @param props - owner share, access hook, locale seat, and the shared store.
     * @returns the button, or nothing when the caller may not archive the row.
     */
    function RowDeleteButton({ sessionId, displayTitle, t, store, useSessionAccess }) {
      const allowed = useSessionAccess(sessionId, 'workspace/archiveSession')
      const [busy, setBusy] = useState(false)
      if (!allowed) return null
      const label = t('actions.delete')
      return h('button', {
        type: 'button',
        className: 'dsr-row-btn',
        'aria-label': label,
        title: label,
        disabled: busy,
        onClick: () => {
          setBusy(true)
          moveToTrash(store, t, sessionId, displayTitle).finally(() => { setBusy(false) })
        },
      }, h(IconTrash, { size: 14 }))
    }

    /**
     * The same delete action as a row-menu entry, for touch and keyboard use.
     * @param props - owner share, menu dismissal, locale seat, and the shared store.
     * @returns the menu row.
     */
    function MenuDeleteItem({ sessionId, displayTitle, t, store, useMenuOpenState, useSessionAccess }) {
      // Both hooks run before the visibility decision so the call order stays
      // stable for rows this action does not apply to.
      const allowed = useSessionAccess(sessionId, 'workspace/archiveSession')
      const [, setMenuOpen] = useMenuOpenState()
      if (!allowed) return null
      return h('button', {
        type: 'button',
        role: 'menuitem',
        className: 'dsr-menu-item',
        onClick: () => {
          setMenuOpen(false)
          void moveToTrash(store, t, sessionId, displayTitle)
        },
      },
      h(IconTrash, { size: 14 }),
      h('span', null, t('actions.delete')))
    }

    /**
     * The frame-wide overlay: the dialog, its confirmation, and one notice.
     * @param props - locale seat and the shared store.
     * @returns the overlay content.
     */
    function RecycleOverlay({ t, store }) {
      const state = useSyncExternalStore(store.subscribe, store.get)
      const toast = state.toast

      useEffect(() => {
        if (toast === null) return
        const timer = window.setTimeout(() => {
          store.set(current => (current.toast === toast ? { ...current, toast: null } : current))
        }, 5200)
        return () => { window.clearTimeout(timer) }
      }, [toast, store])

      // One Escape owner: back out of the confirmation first, then the bin.
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          store.set(current => {
            if (current.confirm !== null) return { ...current, confirm: null }
            if (current.open) return { ...current, open: false }
            return current
          })
        }
        document.addEventListener('keydown', onKeyDown)
        return () => { document.removeEventListener('keydown', onKeyDown) }
      }, [store])

      return h(Fragment, null,
        h('style', { key: 'style' }, CSS),
        state.open
          ? h(TrashPanel, {
            key: 'panel',
            t,
            store,
            revision: state.revision,
            onClose: () => { store.set(current => ({ ...current, open: false })) },
          })
          : null,
        state.confirm !== null
          ? h(ConfirmDialog, {
            key: 'confirm',
            t,
            store,
            request: state.confirm,
            onDismiss: () => { store.set(current => ({ ...current, confirm: null })) },
          })
          : null,
        toast !== null
          ? h(Toast, {
            key: `toast-${String(toast.id)}`,
            t,
            tone: toast.tone,
            text: toast.text,
            action: toast.action,
            onDismiss: () => { store.set(current => ({ ...current, toast: null })) },
          })
          : null)
    }

    /**
     * The recycle-bin dialog: one row per trashed Session.
     * @param props - locale seat, shared store, reload token, and close callback.
     * @returns the dialog.
     */
    function TrashPanel({ t, store, revision, onClose }) {
      const [view, setView] = useState({ loading: true, loaded: false, items: [], error: null })
      const [pending, setPending] = useState(() => new Set())
      const dialogRef = useRef(null)
      useDialogFocus(dialogRef)

      const load = useCallback(async () => {
        setView(current => ({ ...current, loading: true, error: null }))
        try {
          const result = await callHost('state')
          if (!Array.isArray(result.items)) throw new Error('malformed response')
          setView({ loading: false, loaded: true, items: result.items, error: null })
        } catch (error) {
          setView(current => ({ ...current, loading: false, loaded: true, error: { code: error?.code, message: messageOf(error) } }))
        }
      }, [])

      useEffect(() => {
        load()
      }, [load, revision])

      const items = view.items
      const count = items.length

      const markPending = (sessionId, on) => {
        setPending((current) => {
          const next = new Set(current)
          if (on) next.add(sessionId)
          else next.delete(sessionId)
          return next
        })
      }

      const restoreOne = async (item) => {
        markPending(item.sessionId, true)
        try {
          const result = await callHost('restore', { sessionIds: [item.sessionId] })
          const failure = Array.isArray(result.results) ? result.results.find(entry => entry.ok !== true) : undefined
          if (failure !== undefined) {
            pushToast(store, 'error', t('toast.failed', { message: failureText(t, failure.code, failure.error) }))
          } else {
            pushToast(store, 'success', t('toast.restored', { title: itemTitle(item, t) }))
            bump(store)
          }
        } catch (error) {
          pushToast(store, 'error', t('toast.failed', { message: failureText(t, error?.code, messageOf(error)) }))
        } finally {
          markPending(item.sessionId, false)
        }
      }

      const requestPurge = (item) => {
        store.set(current => ({
          ...current,
          confirm: { kind: 'purge', sessionIds: [item.sessionId], title: itemTitle(item, t), live: item.live === true },
        }))
      }

      const requestClear = () => {
        store.set(current => ({
          ...current,
          confirm: { kind: 'clear', sessionIds: items.map(item => item.sessionId) },
        }))
      }

      const bodyState = !view.loaded
        ? h('div', { className: 'dsr-body dsr-body--plain' }, t('panel.loading'))
        : view.error !== null
          ? h(Fragment, null,
            h('div', { className: 'dsr-error', role: 'alert' },
              t('panel.error', { message: failureText(t, view.error.code, view.error.message) })),
            h('div', { className: 'dsr-body dsr-body--plain' },
              h('button', { type: 'button', className: 'dsr-btn', onClick: () => { load() } }, t('panel.retry'))))
          : count === 0
            ? h('div', { className: 'dsr-body dsr-body--plain' },
              h('div', null,
                h('div', null, t('panel.empty')),
                h('div', { className: 'dsr-hint' }, t('panel.emptyHint'))))
            : h('div', { className: `dsr-body${view.loading ? ' dsr-body--busy' : ''}` },
              h('ul', { className: 'dsr-list' },
                items.map(item => h('li', { key: item.sessionId, className: 'dsr-item' },
                  h('div', { className: 'dsr-item-main' },
                    h('div', { className: 'dsr-item-title', title: itemTitle(item, t) }, itemTitle(item, t)),
                    h('div', { className: 'dsr-item-meta' }, itemMeta(item, t))),
                  h('div', { className: 'dsr-item-actions' },
                    h('button', {
                      type: 'button',
                      className: 'dsr-btn',
                      disabled: pending.has(item.sessionId),
                      onClick: () => { void restoreOne(item) },
                    },
                    h('span', { className: 'dsr-btn-icon', style: { display: 'inline-flex' } }, h(IconRestore, { size: 12 })),
                    t('item.restore')),
                    h('button', {
                      type: 'button',
                      className: 'dsr-btn dsr-btn--danger',
                      disabled: pending.has(item.sessionId),
                      title: t('item.purge'),
                      onClick: () => { requestPurge(item) },
                    }, t('item.purge')))))))

      return h('div', {
        className: 'dsr-backdrop',
        onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
      },
      h('div', {
        className: 'dsr-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'dsr-panel-title',
        tabIndex: -1,
        ref: dialogRef,
        'data-session-recycle-panel': 'true',
      },
      h('div', { className: 'dsr-head' },
        h('div', { className: 'dsr-head-text' },
          h('h2', { className: 'dsr-title', id: 'dsr-panel-title' }, t('panel.title')),
          h('p', { className: 'dsr-subtitle' }, t('panel.subtitle'))),
        h('button', {
          type: 'button',
          className: 'dsr-close',
          'aria-label': t('panel.close'),
          title: t('panel.close'),
          onClick: onClose,
        }, h(IconClose, { size: 16 }))),
      bodyState,
      h('div', { className: 'dsr-foot' },
        h('div', { className: 'dsr-foot-left' },
          count > 0 ? t('panel.count', { n: String(count), unit: unitOf(count, t) }) : null),
        h('div', { className: 'dsr-foot-right' },
          h('button', {
            type: 'button',
            className: 'dsr-btn',
            disabled: view.loading,
            onClick: () => { load() },
          }, t('panel.refresh')),
          h('button', {
            type: 'button',
            className: 'dsr-btn dsr-btn--danger',
            disabled: count === 0,
            onClick: requestClear,
          }, t('panel.clear')),
          h('button', { type: 'button', className: 'dsr-btn', onClick: onClose }, t('panel.close'))))))
    }

    /**
     * One irreversible-action confirmation shared by delete, purge, and clear.
     * @param props - locale seat, shared store, request, and dismissal.
     * @returns the dialog.
     */
    function ConfirmDialog({ t, store, request, onDismiss }) {
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const dialogRef = useRef(null)
      useDialogFocus(dialogRef)

      // Escape is owned once by RecycleOverlay, so closing this confirmation
      // does not also close the recycle bin behind it.

      const count = request.sessionIds.length
      const unit = unitOf(count, t)
      const titles = {
        trash: t('confirm.trash.title'),
        purge: t('confirm.purge.title'),
        clear: t('confirm.clear.title'),
      }
      const descriptions = {
        trash: t('confirm.trash.desc', { title: request.title ?? t('panel.untitled') }),
        purge: t('confirm.purge.desc', { title: request.title ?? t('panel.untitled') }),
        clear: t('confirm.clear.descAll', { n: String(count), unit }),
      }
      const actions = {
        trash: t('confirm.trash.action'),
        purge: t('confirm.purge.action'),
        clear: t('confirm.clear.action'),
      }
      const irreversible = request.kind !== 'trash'

      const confirm = async () => {
        setBusy(true)
        setError(null)
        try {
          if (request.kind === 'trash') {
            const result = await callHost('trash', { sessionId: request.sessionIds[0], stopActivity: true })
            if (result.ok !== true) {
              setError(failureText(t, result.code, result.error))
              return
            }
            pushToast(store, 'success', t('toast.trashed'), openBinAction(store, t))
            bump(store)
          } else {
            const result = await callHost('purge', { sessionIds: request.sessionIds })
            const results = Array.isArray(result.results) ? result.results : []
            const failed = results.filter(entry => entry.ok !== true)
            const done = results.length - failed.length
            if (failed.length === 0) {
              pushToast(store, 'success', t('toast.purged'))
            } else if (done > 0) {
              pushToast(store, 'error', t('toast.purgedPartial', {
                done: String(done), unit: unitOf(done, t), failed: String(failed.length),
              }))
            } else {
              const first = failed[0]
              setError(failureText(t, first?.code, first?.error))
              return
            }
            bump(store)
          }
          onDismiss()
        } catch (failure) {
          setError(failureText(t, failure?.code, messageOf(failure)))
        } finally {
          setBusy(false)
        }
      }

      return h('div', {
        className: 'dsr-backdrop',
        onMouseDown: (event) => { if (event.target === event.currentTarget && !busy) onDismiss() },
      },
      h('div', {
        className: 'dsr-dialog dsr-dialog--confirm',
        role: irreversible ? 'alertdialog' : 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'dsr-confirm-title',
        'aria-describedby': 'dsr-confirm-desc',
        tabIndex: -1,
        ref: dialogRef,
      },
      h('div', { className: 'dsr-head' },
        h('div', { className: 'dsr-head-text' },
          h('h2', { className: 'dsr-title', id: 'dsr-confirm-title' }, titles[request.kind]),
          h('p', { className: 'dsr-subtitle', id: 'dsr-confirm-desc' }, descriptions[request.kind]))),
      request.kind === 'purge' && request.live === true
        ? h('p', { className: 'dsr-note' }, t('confirm.purge.live'))
        : null,
      error !== null ? h('div', { className: 'dsr-error', role: 'alert' }, error) : null,
      h('div', { className: 'dsr-foot' },
        h('div', { className: 'dsr-foot-left' }),
        h('div', { className: 'dsr-foot-right' },
          h('button', { type: 'button', className: 'dsr-btn', disabled: busy, onClick: onDismiss }, t('confirm.cancel')),
          h('button', {
            type: 'button',
            className: `dsr-btn${irreversible ? ' dsr-btn--danger' : ''}`,
            disabled: busy,
            onClick: () => { void confirm() },
          }, actions[request.kind])))))
    }

    /**
     * One transient notice with an optional inline action.
     * @param props - text, tone, optional action, and dismissal.
     * @returns the notice.
     */
    function Toast({ t, tone, text, action, onDismiss }) {
      return h('div', {
        className: `dsr-toast${tone === 'error' ? ' dsr-toast--error' : ''}`,
        role: tone === 'error' ? 'alert' : 'status',
      },
      h('div', { className: 'dsr-toast-text' }, text),
      action !== null && action !== undefined
        ? h('button', {
          type: 'button',
          className: 'dsr-toast-action',
          onClick: () => { action.run(); onDismiss() },
        }, action.label)
        : null,
      h('button', {
        type: 'button',
        className: 'dsr-close',
        'aria-label': t('actions.close'),
        onClick: onDismiss,
      }, h(IconClose, { size: 14 })))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const store = createStore({ open: false, revision: 0, confirm: null, toast: null })

        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'session-recycle: dictionaries')

        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'session-recycle',
          order: 900,
          locale: NS,
        }, props => h(FooterButton, { ...props, store })))

        ctx.slots.inject('sidebar.workspaces.session.row.action', () => ctx.slots.register({
          name: 'sidebar.workspaces.session.row.action',
          id: 'session-recycle-delete',
          order: 150,
          locale: NS,
        }, props => h(RowDeleteButton, { ...props, store })))

        ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'session-recycle-delete',
          order: 700,
          locale: NS,
        }, props => h(MenuDeleteItem, { ...props, store })))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-recycle-overlay',
          order: 400,
          locale: NS,
        }, props => h(RecycleOverlay, { ...props, store })))
      },
    }
  },
})
