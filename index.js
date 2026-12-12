/**
 * Host half of the session recycle bin.
 *
 * The recycle bin reuses the Workspace registry's durable archive set as the
 * trash: "deleting" a conversation archives it (hidden from every grouping
 * surface, log and workspace position intact), restoring it unarchives it, and
 * permanent deletion removes the stored Session log itself.
 *
 * The browser half reaches these operations over the Web carrier registered
 * here, because an installed bundle cannot add a generated Remote namespace.
 * Every mutation requires the plugin's own request header, which a cross-site
 * page cannot send without a preflight this route never approves.
 */
import { promises as fsp } from 'node:fs'
import path from 'node:path'

/** Absolute route prefix served by this plugin. */
const ROUTE_PREFIX = '/session-recycle'

/** Request header the browser half sends; a cross-origin form post cannot set it. */
const CLIENT_HEADER = 'x-dsh-session-recycle'

/** Request bodies are two short id lists, so a small bound is generous. */
const MAX_BODY_BYTES = 64 * 1024

/** One id list never exceeds the number of Sessions a person can click through. */
const MAX_IDS = 500

/** Physical session-log file names owned by the JSONL persistence backend. */
const LOG_FILE = /^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/

export const inject = ['webServer', 'sessionQuery', 'workspaceRegistry', 'sessionPersistence', 'sessions']

/** One rejected request with its intended HTTP status. */
class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'SessionRecycleRequestError'
    this.status = status
  }
}

/**
 * Answer one request with JSON.
 * @param res - the response being owned by this route.
 * @param status - HTTP status code.
 * @param payload - JSON-serializable body.
 */
function writeJson(res, status, payload) {
  if (res.writableEnded || res.headersSent) return
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', String(body.byteLength))
  res.end(body)
}

/**
 * Read one bounded JSON object body.
 * @param req - the incoming request.
 * @returns the parsed object, or an empty object for an absent body.
 */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, 'request body too large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'request body is not valid JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RequestError(400, 'request body must be a JSON object')
  }
  return parsed
}

/**
 * Validate a Session id list from a request body.
 * @param value - the raw field value.
 * @returns the de-duplicated, trimmed ids.
 */
function readIdList(value) {
  if (!Array.isArray(value)) throw new RequestError(400, 'sessionIds must be an array')
  const ids = []
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0) {
      throw new RequestError(400, 'sessionIds must contain non-empty strings')
    }
    if (seen.has(item)) continue
    seen.add(item)
    ids.push(item)
  }
  if (ids.length === 0) throw new RequestError(400, 'sessionIds must not be empty')
  if (ids.length > MAX_IDS) throw new RequestError(400, `sessionIds must hold at most ${MAX_IDS} ids`)
  return ids
}

/**
 * Validate one Session id from a request body.
 * @param value - the raw field value.
 * @returns the id.
 */
function readId(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new RequestError(400, 'sessionId must be a non-empty string')
  }
  return value
}

/**
 * Render an unexpected failure as text without leaking a stack trace.
 * @param error - the caught value.
 * @returns a short message.
 */
function messageOf(error) {
  if (error instanceof Error && typeof error.message === 'string') return error.message
  return String(error)
}

/**
 * Report whether a deletion failure is the operating system holding the file.
 * @param error - the caught value.
 * @returns `locked` for a sharing/lock violation, `failed` otherwise.
 */
function removalFailureCode(error) {
  const code = error !== null && typeof error === 'object' ? String(error.code ?? '') : ''
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? 'locked' : 'failed'
}

/**
 * Map an archive refusal to the stable code the browser half translates.
 * @param error - the caught value.
 * @returns one of `activity`, `unknown-session`, or `failed`.
 */
function archiveFailureCode(error) {
  const name = error !== null && typeof error === 'object' ? String(error.name ?? '') : ''
  if (name === 'WorkspaceActiveSessionError') return 'activity'
  if (name === 'WorkspaceUnknownSessionError') return 'unknown-session'
  return 'failed'
}

/**
 * Register the recycle-bin routes for one Host context.
 * @param ctx - the plugin context, with its declared services resolved.
 */
export function apply(ctx) {
  /**
   * Answer whether a request may mutate state: same origin and plugin header.
   * @param req - the incoming request.
   * @returns the rejection status, or null when admitted.
   */
  const admissionOf = (req) => {
    if (req.headers[CLIENT_HEADER] !== '1') return 'missing client header'
    const origin = req.headers.origin
    if (typeof origin !== 'string' || origin.length === 0 || origin === 'null') return null
    const expected = ctx.webServer.getOrigin()
    return origin === expected ? null : 'origin not allowed'
  }

  /**
   * Wrap one handler with admission, method matching, and error rendering.
   * @param method - required HTTP method.
   * @param handler - the operation, receiving the request body.
   * @returns the route handler.
   */
  const route = (method, handler) => async (req, res) => {
    const rejection = admissionOf(req)
    if (rejection !== null) {
      writeJson(res, 403, { ok: false, code: 'forbidden', error: rejection })
      return
    }
    if (req.method !== method) {
      res.setHeader('allow', method)
      writeJson(res, 405, { ok: false, code: 'method', error: `use ${method}` })
      return
    }
    try {
      const body = method === 'GET' ? {} : await readJsonBody(req)
      writeJson(res, 200, await handler(body))
    } catch (error) {
      if (error instanceof RequestError) {
        writeJson(res, error.status, { ok: false, code: 'bad-request', error: error.message })
        return
      }
      ctx.logger?.warn?.('session-recycle: request failed: %s', messageOf(error))
      writeJson(res, 500, { ok: false, code: 'failed', error: messageOf(error) })
    }
  }

  /** @returns the archived ids the registry currently holds, or none while it is not ready. */
  const archivedIds = () => {
    try {
      return [...ctx.workspaceRegistry.archivedSessionIds]
    } catch {
      return []
    }
  }

  /**
   * Read the Session corpus once for both listing and lineage.
   * @returns header records by Session id.
   */
  const corpusById = async () => {
    const records = await ctx.sessionQuery.listSessions()
    const byId = new Map()
    for (const record of records) byId.set(record.header.id, record.header)
    return byId
  }

  /** @returns the ids of Sessions live in this process. */
  const liveIds = () => new Set(ctx.sessions.list().map(session => session.id))

  /**
   * Collect one Session and every descendant Session (subagent transcripts).
   * @param roots - requested ids.
   * @param headers - the corpus, keyed by id.
   * @returns the request order plus descendants, de-duplicated.
   */
  const withDescendants = (roots, headers) => {
    const children = new Map()
    for (const header of headers.values()) {
      const parent = header.parentSession
      if (parent === undefined) continue
      const list = children.get(parent)
      if (list === undefined) children.set(parent, [header.id])
      else list.push(header.id)
    }
    const ordered = []
    const seen = new Set()
    const visit = (id) => {
      if (seen.has(id)) return
      seen.add(id)
      ordered.push(id)
      for (const child of children.get(id) ?? []) visit(child)
    }
    for (const id of roots) visit(id)
    return ordered
  }

  /**
   * Delete one Session's stored log files, leaving unrelated files alone.
   * @param sessionId - the Session to erase.
   * @returns the number of removed log files, or null when nothing is stored.
   */
  const eraseLog = async (sessionId) => {
    const snapshot = await ctx.sessionPersistence.stat(sessionId)
    if (snapshot === undefined) return null
    const location = snapshot.location
    if (location === undefined) return null
    if (location.kind !== 'jsonl' || typeof location.path !== 'string') {
      throw new RequestError(409, `unsupported session storage kind: ${String(location.kind)}`)
    }
    const directory = path.dirname(location.path)
    const entries = await fsp.readdir(directory, { withFileTypes: true })
    let removed = 0
    for (const entry of entries) {
      if (!entry.isFile() || !LOG_FILE.test(entry.name)) continue
      await fsp.rm(path.join(directory, entry.name), { force: true })
      removed += 1
    }
    if (removed === 0) {
      throw new RequestError(409, 'the stored session log did not match the expected file layout')
    }
    // Keep anything this plugin does not own (leases, foreign drafts); an
    // emptied directory still disappears.
    try {
      await fsp.rmdir(directory)
    } catch {
      // Not empty, or already gone: both leave the Session unusable, which is
      // what permanent deletion means.
    }
    return removed
  }

  /** List the trash: archived Sessions that still exist, newest first. */
  const state = async () => {
    const archived = archivedIds()
    if (archived.length === 0) return { ok: true, version: 2, items: [] }
    const headers = await corpusById()
    const live = liveIds()
    const ids = archived.filter(id => headers.has(id) || live.has(id))
    if (ids.length === 0) return { ok: true, version: 2, items: [] }

    let titles = new Map()
    try {
      const snapshots = await ctx.sessionQuery.readTitleSnapshots(ids)
      for (const result of snapshots) {
        if (result.status !== 'fulfilled') continue
        const title = result.value.title?.title
        if (typeof title === 'string' && title.length > 0) titles.set(result.sessionId, title)
      }
    } catch (error) {
      ctx.logger?.warn?.('session-recycle: title lookup failed: %s', messageOf(error))
      titles = new Map()
    }

    const workspaceTitles = new Map()
    for (const workspace of ctx.workspaceRegistry.list()) {
      for (const sessionId of workspace.sessionIds) workspaceTitles.set(sessionId, workspace.title)
    }

    const items = []
    for (let index = ids.length - 1; index >= 0; index -= 1) {
      const sessionId = ids[index]
      const header = headers.get(sessionId)
      items.push({
        sessionId,
        title: titles.get(sessionId) ?? '',
        cwd: header !== undefined && typeof header.cwd === 'string' ? header.cwd : '',
        workspaceTitle: workspaceTitles.get(sessionId) ?? '',
        createdAt: header !== undefined ? header.createdAt : null,
        isSubagent: header !== undefined && header.origin === 'subagent',
        live: live.has(sessionId),
      })
    }
    return { ok: true, version: 2, items }
  }

  /** Move one Session to the trash (archive it). */
  const trash = async (body) => {
    const sessionId = readId(body.sessionId)
    const stopActivity = body.stopActivity === true
    try {
      await ctx.workspaceRegistry.archiveSession(sessionId, stopActivity ? { stopActivity: true } : {})
    } catch (error) {
      return { ok: false, code: archiveFailureCode(error), error: messageOf(error) }
    }
    return { ok: true, sessionId }
  }

  /** Restore archived Sessions to their workspace positions. */
  const restore = async (body) => {
    const ids = readIdList(body.sessionIds)
    const results = []
    for (const sessionId of ids) {
      try {
        await ctx.workspaceRegistry.unarchiveSession(sessionId)
        results.push({ sessionId, ok: true })
      } catch (error) {
        results.push({ sessionId, ok: false, code: 'failed', error: messageOf(error) })
      }
    }
    return { ok: true, results }
  }

  /** Permanently erase stored Sessions and their subagent transcripts. */
  const purge = async (body) => {
    const ids = readIdList(body.sessionIds)
    const headers = await corpusById()
    const targets = withDescendants(ids, headers)
    const results = []
    for (const sessionId of targets) {
      // A Session that is still loaded in this process is erased too: the JSONL
      // backend opens the log for each append batch and closes it again, so an
      // idle live Session holds no file handle. Only a genuine OS lock refuses.
      try {
        const removed = await eraseLog(sessionId)
        results.push({ sessionId, ok: true, removedFiles: removed ?? 0 })
      } catch (error) {
        const code = error instanceof RequestError ? 'layout' : removalFailureCode(error)
        results.push({ sessionId, ok: false, code, error: messageOf(error) })
      }
    }
    // The archived id is deliberately left in the registry's archive set: the
    // connected page still holds that Session in memory and would otherwise
    // resurrect a row that can no longer be opened. An archived id without a
    // stored Session is already an accepted state, and it stays invisible.
    return { ok: true, results }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/state`,
    handler: route('GET', state),
  }), 'session-recycle: trash listing route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/trash`,
    handler: route('POST', trash),
  }), 'session-recycle: trash route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/restore`,
    handler: route('POST', restore),
  }), 'session-recycle: restore route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/purge`,
    handler: route('POST', purge),
  }), 'session-recycle: purge route')
}
