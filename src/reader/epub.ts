import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js/lib/zip-core-native.js'

const MiB = 1024 * 1024
export const maxBookSize = 50 * MiB
const maxTextSize = 3 * MiB
const maxImageSize = 5 * MiB
const images = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'])
const textTypes = new Set(['application/xhtml+xml', 'text/html'])
const blocks = 'address article aside b bdi bdo blockquote br caption cite code dd del details dfn div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i ins kbd li mark ol p pre q rp rt ruby s samp section small span strong sub summary sup table tbody td th thead tfoot tr u ul var wbr'.split(' ')
const allowed = new Set(blocks)
const discard = new Set(['applet', 'audio', 'base', 'button', 'canvas', 'embed', 'form', 'frame', 'head', 'iframe', 'input', 'link', 'math', 'meta', 'noscript', 'object', 'script', 'select', 'style', 'template', 'textarea', 'video'])

export type BookErrorCode = 'format' | 'size' | 'invalid' | 'protected'
export class BookError extends Error {
  constructor(readonly code: BookErrorCode) { super(code) }
}

export type Location = { path: string; fragment: string }
export type Chapter = { path: string; label: string }
export type Contents = Location & { label: string; depth: number }
type Item = { path: string; type: string; properties: string[] }

// References are resolved inside the archive, never as browser or network URLs.
export function resolveLocation(base: string, href: string): Location | null {
  const [rawPath, ...hash] = href.trim().split('#')
  const relative = rawPath.split('?')[0]
  try {
    const fragment = decodeURIComponent(hash.join('#'))
    if (!relative) return base ? { path: base, fragment } : null
    if (relative.startsWith('/')) return null
    const encoded = relative.split('/').map(part => decodeURIComponent(part))
    if (encoded.some(part => /[\\\/:\u0000-\u001f]/.test(part))) return null
    const parts = base.split('/').slice(0, -1)
    for (const part of encoded) {
      if (part === '..') {
        if (!parts.length) return null
        parts.pop()
      } else if (part && part !== '.') parts.push(part)
    }
    return parts.length ? { path: parts.join('/'), fragment } : null
  } catch { return null }
}

function named(root: Document | Element, tag: string) {
  return [...root.getElementsByTagNameNS('*', tag)]
}

function xml(text: string) {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (named(doc, 'parsererror').length) throw new BookError('invalid')
  return doc
}

function markup(text: string): ParentNode {
  // Template content stays inert, including malformed HTML and remote resource references.
  const template = document.createElement('template')
  template.innerHTML = text
  return template.content
}

function trimText(value: string | null | undefined) {
  return value?.replace(/\s+/g, ' ').trim().slice(0, 350) ?? ''
}

function imageData(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function openEpub(file: Blob, fileName: string) {
  if (file.size > maxBookSize) throw new BookError('size')
  if (!/\.epub$/i.test(fileName)) throw new BookError('format')
  const archive = new ZipReader(new BlobReader(file), { useWebWorkers: false })
  const files = new Map<string, FileEntry>()

  async function extract(path: string, limit: number, mime = '') {
    const entry = files.get(path)
    if (!entry) throw new BookError('invalid')
    if (entry.encrypted) throw new BookError('protected')
    if (entry.uncompressedSize > limit) throw new BookError('size')
    let size = 0
    const chunks: ArrayBuffer[] = []
    await entry.getData(new WritableStream<Uint8Array>({ write(chunk) {
      size += chunk.byteLength
      if (size > limit) throw new BookError('size')
      chunks.push(Uint8Array.from(chunk).buffer)
    } }), { checkSignature: true })
    return new Blob(chunks, { type: mime })
  }

  try {
    for await (const entry of archive.getEntriesGenerator()) {
      if (!entry.directory) files.set(entry.filename, entry)
      if (files.size > 8000) throw new BookError('size')
    }
    if ((await (await extract('mimetype', 100)).text()).trim() !== 'application/epub+zip') throw new BookError('format')
    const readText = async (path: string) => (await extract(path, maxTextSize)).text()
    const container = xml(await readText('META-INF/container.xml'))
    const rootFile = named(container, 'rootfile')[0]?.getAttribute('full-path')
    const packagePath = rootFile && resolveLocation('', rootFile)?.path
    if (!packagePath) throw new BookError('invalid')

    const packageDoc = xml(await readText(packagePath))
    const metadata = named(packageDoc, 'metadata')[0]
    const title = trimText(metadata && named(metadata, 'title')[0]?.textContent) || fileName.replace(/\.epub$/i, '')
    const author = trimText(metadata && named(metadata, 'creator')[0]?.textContent)
    const language = trimText(metadata && named(metadata, 'language')[0]?.textContent)
    const manifest = new Map<string, Item>()
    const byPath = new Map<string, Item>()
    for (const item of named(packageDoc, 'item')) {
      const id = item.getAttribute('id')
      const target = resolveLocation(packagePath, item.getAttribute('href') ?? '')
      if (!id || !target || !files.has(target.path)) continue
      const value = { path: target.path, type: item.getAttribute('media-type') ?? '', properties: (item.getAttribute('properties') ?? '').split(/\s+/) }
      manifest.set(id, value)
      byPath.set(value.path, value)
    }

    const spine = named(packageDoc, 'spine')[0]
    if (!spine) throw new BookError('invalid')
    const ordered = named(spine, 'itemref').flatMap(ref => {
      const item = manifest.get(ref.getAttribute('idref') ?? '')
      return item && textTypes.has(item.type) ? [{ path: item.path, linear: ref.getAttribute('linear') !== 'no' }] : []
    })
    const paths = new Set(ordered.map(item => item.path))
    if (!paths.size) throw new BookError('invalid')
    if ([...paths].some(path => files.get(path)?.encrypted)) throw new BookError('protected')
    if (files.has('META-INF/encryption.xml')) {
      const protection = xml(await readText('META-INF/encryption.xml'))
      const encrypted = named(protection, 'CipherReference').some(ref => {
        const target = resolveLocation('', ref.getAttribute('URI') ?? '')
        return target && paths.has(target.path)
      })
      if (encrypted) throw new BookError('protected')
    }

    const contents: Contents[] = []
    function add(reference: string | null, label: string, depth: number, from: string) {
      if (!reference || !label) return
      const target = resolveLocation(from, reference)
      if (target && paths.has(target.path)) contents.push({ ...target, label, depth: Math.min(depth, 4) })
    }
    const nav = [...manifest.values()].find(item => item.properties.includes('nav'))
    const ncx = manifest.get(spine.getAttribute('toc') ?? '') ?? [...manifest.values()].find(item => item.type === 'application/x-dtbncx+xml')
    // A broken optional TOC must not prevent reading the spine.
    try {
      if (nav) {
        const page = markup(await readText(nav.path))
        const toc = [...page.querySelectorAll('nav')].find(node => (node.getAttribute('epub:type') ?? '').split(/\s+/).includes('toc') || node.getAttribute('role') === 'doc-toc')
        for (const anchor of toc?.querySelectorAll('a[href]') ?? []) {
          let depth = 0
          for (let parent = anchor.parentElement; parent && parent !== toc; parent = parent.parentElement) if (parent.localName === 'ol' || parent.localName === 'ul') depth++
          add(anchor.getAttribute('href'), trimText(anchor.textContent), Math.max(0, depth - 1), nav.path)
        }
      }
    } catch { contents.length = 0 }
    try {
      if (!contents.length && ncx) {
        const doc = xml(await readText(ncx.path))
        for (const point of named(doc, 'navPoint')) {
          const content = [...point.children].find(node => node.localName === 'content')
          const label = [...point.children].find(node => node.localName === 'navLabel')
          let depth = 0
          for (let parent = point.parentElement; parent?.localName === 'navPoint'; parent = parent.parentElement) depth++
          add(content?.getAttribute('src') ?? null, trimText(label?.textContent), depth, ncx.path)
        }
      }
    } catch { contents.length = 0 }
    const labels = new Map<string, string>()
    for (const entry of contents) if (!labels.has(entry.path)) labels.set(entry.path, entry.label)
    const chapters: Chapter[] = [...paths].map(path => ({ path, label: labels.get(path) ?? '' }))
    const readingOrder = [...new Set(ordered.filter(item => item.linear).map(item => item.path))]

    async function render(path: string) {
      if (!paths.has(path)) throw new BookError('invalid')
      const body = markup(await readText(path))
      const fragment = document.createDocumentFragment()
      const pendingImages = new Map<string, { item: Item; targets: HTMLImageElement[] }>()
      let imageCount = 0
      let nodeCount = 0

      function copy(source: Node, parent: Node, depth: number) {
        if (depth > 120 || ++nodeCount > 65000) throw new BookError('size')
        if (source.nodeType === Node.TEXT_NODE) {
          parent.appendChild(document.createTextNode(source.textContent ?? ''))
          return
        }
        if (!(source instanceof Element)) return
        const tag = source.localName.toLowerCase()
        if (discard.has(tag)) return
        const identifier = source.getAttribute('id') || source.getAttribute('xml:id') || (tag === 'a' && source.getAttribute('name'))
        if (tag === 'img' || tag === 'image') {
          const reference = source.getAttribute('src') ?? source.getAttribute('href') ?? source.getAttribute('xlink:href') ?? ''
          const target = resolveLocation(path, reference)
          const item = target && byPath.get(target.path)
          if (!item || !images.has(item.type) || imageCount++ >= 40) return
          const image = document.createElement('img')
          image.alt = trimText(source.getAttribute('alt') ?? source.closest('svg')?.querySelector('title')?.textContent)
          if (identifier) image.dataset.epubId = identifier
          parent.appendChild(image)
          const group = pendingImages.get(item.path) ?? { item, targets: [] }
          group.targets.push(image)
          pendingImages.set(item.path, group)
          return
        }
        if (tag === 'title') return
        const link = tag === 'a' ? resolveLocation(path, source.getAttribute('href') ?? '') : null
        const internal = link && source.hasAttribute('href') && paths.has(link.path)
        const element = document.createElement(internal ? 'a' : allowed.has(tag) ? tag : 'span')
        if (identifier) element.dataset.epubId = identifier
        if (internal) {
          element.setAttribute('href', '#')
          element.dataset.epubPath = link.path
          element.dataset.epubFragment = link.fragment
        }
        const direction = source.getAttribute('dir')
        if (direction === 'rtl' || direction === 'ltr' || direction === 'auto') element.dir = direction
        if (tag === 'details') element.setAttribute('open', '')
        if (tag === 'td' || tag === 'th' || tag === 'ol') {
          for (const attr of ['colspan', 'rowspan', 'start']) {
            const value = source.getAttribute(attr)
            if (value && /^\d{1,3}$/.test(value)) element.setAttribute(attr, value)
          }
        }
        for (const child of source.childNodes) copy(child, element, depth + 1)
        parent.appendChild(element)
      }

      for (const node of body.childNodes) copy(node, fragment, 0)
      let imageBudget = 16 * MiB
      for (const { item, targets } of pendingImages.values()) {
        try {
          const blob = await extract(item.path, Math.min(imageBudget, maxImageSize), item.type)
          imageBudget -= blob.size
          const url = await imageData(blob)
          for (const image of targets) image.src = url
          await targets[0].decode()
        } catch {
          for (const image of targets) {
            if (image.alt) image.replaceWith(document.createTextNode(image.alt))
            else image.remove()
          }
        }
      }
      return fragment
    }

    return { title, author, language, contents, chapters, readingOrder: readingOrder.length ? readingOrder : [...paths], render, close: () => archive.close() }
  } catch (error) {
    await archive.close()
    throw error
  }
}

export type Epub = Awaited<ReturnType<typeof openEpub>>
