import { isBrowserPreview } from '@/github'

export type LocalBook = { id: string; title: string; author: string; name: string; added: number; file?: Blob }
export type Position = { path: string; fragment?: string; fraction: number }
type BookMetadata = Omit<LocalBook, 'file'> & { size: number }
type StorageRequest = { op: 'read' | 'write' | 'list' | 'delete'; path: string; content?: string }
type StorageResult = { ok: boolean; errorCode?: string; content?: string; entries?: { path: string }[]; truncated?: boolean }
const chunkSize = 1024 * 1024
const booksPath = 'reader/books'
const preferencesPath = 'reader/preferences.json'

let channel: BroadcastChannel | undefined
type Pending = { acknowledge: () => void; receive: (reply: StorageResult) => void }
const pending = new Map<string, Pending>()

async function send(request: StorageRequest): Promise<StorageResult> {
  const response = await fetch('/wake')
  if (!response.ok) throw new Error('Storage unavailable')
  if (!channel) {
    channel = new BroadcastChannel('cindy-epub-reader/v1')
    channel.onmessage = ({ data }) => {
      const call = pending.get(data?.id)
      if (data?.type === 'ack') call?.acknowledge()
      if (data?.type === 'result') call?.receive(data.result)
    }
  }
  const connection = channel
  const id = hex(crypto.getRandomValues(new Uint8Array(16)))
  return new Promise((resolve, reject) => {
    const retry = window.setInterval(() => connection.postMessage({ id, request }), 450)
    const timeout = window.setTimeout(() => {
      cleanUp()
      reject(new Error('Storage timed out'))
    }, 12000)
    function cleanUp() {
      clearInterval(retry)
      clearTimeout(timeout)
      pending.delete(id)
    }
    pending.set(id, {
      acknowledge: () => clearInterval(retry),
      receive(result) {
        cleanUp()
        if (result?.ok || (request.op === 'read' && result?.errorCode === 'NOT_FOUND')) resolve(result)
        else reject(new Error(result?.errorCode || 'Storage unavailable'))
      },
    })
    connection.postMessage({ id, request })
  })
}

let database: Promise<IDBDatabase> | undefined

function openLibrary() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cindy-epub-library', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('books', { keyPath: 'id' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }).catch(error => { database = undefined; throw error })
  }
  return database
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openLibrary()
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction('books', mode)
    const request = action(transaction.objectStore('books'))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function listBooks(): Promise<LocalBook[]> {
  if (isBrowserPreview) return transaction<LocalBook[]>('readonly', store => store.getAll())
  const { entries, truncated } = await send({ op: 'list', path: booksPath })
  if (!entries || truncated) throw new Error('Bookshelf could not be listed')
  const books: LocalBook[] = []
  for (const { path } of entries) {
    if (!path.startsWith(booksPath + '/') || !path.endsWith('/book.json')) continue
    const { content } = await send({ op: 'read', path })
    if (!content) continue
    try {
      const book = JSON.parse(content) as BookMetadata
      if (path === bookPath(book.id) + '/book.json' && typeof book.title === 'string' && typeof book.name === 'string') books.push(book)
    } catch { /* A damaged entry does not hide the rest of the shelf. */ }
  }
  return books
}

function bookPath(id: string) { return booksPath + '/' + id }
function partPath(id: string, index: number) { return bookPath(id) + '/part-' + index + '.bin' }

export async function storeBook(book: LocalBook & { file: Blob }) {
  if (isBrowserPreview) {
    await transaction('readwrite', store => store.put(book))
    return
  }
  const { file, ...metadata } = book
  const header = bookPath(book.id) + '/book.json'
  const existing = await send({ op: 'read', path: header })
  if (existing.ok) return // Identical file content is already in the library.
  let index = 0
  try {
    for (let offset = 0; offset < file.size; offset += chunkSize) {
      const part = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer())
      const strings: string[] = []
      for (let cursor = 0; cursor < part.length; cursor += 8192) strings.push(String.fromCharCode(...part.subarray(cursor, cursor + 8192)))
      await send({ op: 'write', path: partPath(book.id, index++), content: btoa(strings.join('')) })
    }
    await send({ op: 'write', path: header, content: JSON.stringify({ ...metadata, size: file.size }) })
  } catch (error) {
    // A timeout can lose the acknowledgement for a successful write. Check the commit marker before cleanup.
    const check = await send({ op: 'read', path: header }).catch(() => null)
    if (check?.ok) return
    if (check) {
      for (let item = 0; item < index; item++) await send({ op: 'delete', path: partPath(book.id, item) }).catch(() => {})
    }
    throw error
  }
}

export async function readBook(book: LocalBook) {
  if (book.file) return book.file
  const { size } = book as BookMetadata
  if (!Number.isSafeInteger(size) || size <= 0 || size > 50 * chunkSize) throw new Error('Invalid book size')
  const parts: ArrayBuffer[] = []
  for (let offset = 0; offset < size; offset += chunkSize) {
    const { content } = await send({ op: 'read', path: partPath(book.id, parts.length) })
    if (typeof content !== 'string') throw new Error('Book is incomplete')
    const decoded = Uint8Array.from(atob(content), char => char.charCodeAt(0))
    if (decoded.byteLength !== Math.min(chunkSize, size - offset)) throw new Error('Book is incomplete')
    parts.push(decoded.buffer)
  }
  return new Blob(parts)
}

export async function deleteBook(id: string) {
  if (isBrowserPreview) {
    await transaction('readwrite', store => store.delete(id))
    return
  }
  const prefix = bookPath(id) + '/'
  await send({ op: 'delete', path: prefix + 'book.json' })
  const { entries } = await send({ op: 'list', path: booksPath })
  for (const entry of entries ?? []) {
    if (entry.path.startsWith(prefix) && entry.path.endsWith('.bin')) await send({ op: 'delete', path: entry.path })
  }
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function bookId(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return hex(new Uint8Array(digest))
}

let preferences: Record<string, unknown> | undefined
let revision = 0
let savedRevision = 0
let write: Promise<void> | undefined

export async function loadPreferences() {
  if (isBrowserPreview || preferences) return
  const { content } = await send({ op: 'read', path: preferencesPath })
  const value: unknown = content ? JSON.parse(content) : {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid preferences')
  preferences = value as Record<string, unknown>
}

export function getPreference<T>(key: string, fallback: T): T {
  if (!isBrowserPreview) return preferences?.[key] as T ?? fallback
  try { return JSON.parse(localStorage.getItem('epub-reader:' + key) ?? 'null') ?? fallback } catch { return fallback }
}

export function setPreference(key: string, value: unknown) {
  if (!isBrowserPreview) {
    if (!preferences) return false
    if (value === null) delete preferences[key]
    else preferences[key] = value
    revision++
    return true
  }
  try {
    if (value === null) localStorage.removeItem('epub-reader:' + key)
    else localStorage.setItem('epub-reader:' + key, JSON.stringify(value))
    return true
  } catch { return false }
}

export function flushPreferences() {
  if (write) return write
  if (isBrowserPreview || !preferences || revision === savedRevision) return Promise.resolve()
  write = (async () => {
    while (revision !== savedRevision) {
      const next = revision
      await send({ op: 'write', path: preferencesPath, content: JSON.stringify(preferences) })
      savedRevision = next
    }
  })().finally(() => { write = undefined })
  return write
}
