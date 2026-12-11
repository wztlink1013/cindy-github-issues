import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight, List, LoaderCircle, Plus, Trash2, Type, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { isBrowserPreview } from '@/github'
import type { Bookshelf } from './bookshelf'
import { BookError, maxBookSize, openEpub, type Epub, type Location } from './epub'
import { bookId, deleteBook, flushPreferences, getPreference, readBook, setPreference, storeBook, type LocalBook, type Position } from './library'
import './reader.css'

const copy = {
  title: ['阅读', 'Reading'], back: ['返回书架', 'Back to bookshelf'], shelf: ['书架', 'Bookshelf'],
  import: ['导入 EPUB', 'Import EPUB'], drop: ['把 EPUB 拖到这里', 'Drop an EPUB here'],
  private: ['书籍和进度保存在这台电脑，可离线阅读。', 'Books and progress stay on this device and are available offline.'],
  limits: ['支持 50 MiB 以内、无 DRM 的可重排 EPUB。', 'Supports reflowable, DRM-free EPUBs up to 50 MiB.'],
  last: ['上次阅读', 'Last read'], collection: ['全部书籍', 'All books'], open: ['打开', 'Open'],
  empty: ['书架还是空的', 'Your bookshelf is empty'], loading: ['正在打开…', 'Opening…'],
  importing: ['正在导入…', 'Importing…'], contents: ['目录', 'Contents'], prev: ['上一章', 'Previous chapter'],
  next: ['下一章', 'Next chapter'], smaller: ['缩小字号', 'Decrease font size'], larger: ['放大字号', 'Increase font size'],
  remove: ['从书架移除', 'Remove from bookshelf'], cancel: ['取消', 'Cancel'], resume: ['继续阅读', 'Continue reading'],
  removing: ['正在移除…', 'Removing…'], removeCopy: ['会移除书架里的副本和阅读进度，原文件会保留。', 'This removes the bookshelf copy and its reading progress. The original file stays in place.'],
  font: ['字号', 'Font size'],
  typeface: ['阅读字体', 'Reading font'],
  format: ['请选择 .epub 格式的文件。', 'Select a file in .epub format.'],
  size: ['文件超过 50 MiB，或书内单项内容过大。', 'The file exceeds 50 MiB, or an item in the book is too large.'],
  protected: ['这本 EPUB 有加密保护，无法阅读。', 'This EPUB is encrypted and cannot be read.'],
  invalid: ['无法读取这本 EPUB。文件可能已损坏，或使用了不支持的格式。', 'Unable to read this EPUB. It may be damaged or use an unsupported format.'],
  storage: ['无法保存到本机书架。', 'Unable to save to the local bookshelf.'],
  session: ['暂时只能在本次打开的页面阅读。', 'This book can only be read during this visit.'],
  progress: ['本机存储不可用，无法保存阅读进度与偏好。', 'Local storage is unavailable. Reading progress and preferences cannot be saved.'],
  library: ['无法读取本机书架。', 'Unable to load the local bookshelf.'], chapter: ['章节', 'Chapter'],
} as const

function readFont() { return Math.min(30, Math.max(14, Number(getPreference('font', 19)) || 19)) }

const typefaces = {
  system: ['系统默认', 'System default'],
  serif: ['宋体风格', 'Serif'],
  kai: ['楷体风格', 'Kai-style'],
} as const
const typefaceOptions = Object.keys(typefaces) as (keyof typeof typefaces)[]

function readTypeface() {
  const saved = getPreference<unknown>('typeface', 'system')
  return typefaceOptions.find(option => option === saved) ?? 'system'
}

type Page = Location & { fraction: number; resume?: boolean }
type OpenBook = { book: LocalBook; epub: Epub }

export function Reader({ visible, english, bookshelf, request, onRequestHandled }: {
  visible: boolean; english: boolean; bookshelf: Bookshelf; request: LocalBook | 'shelf' | null; onRequestHandled: (request: null) => void
}) {
  const { books, setBooks, loading, libraryError, progressError, recentBook, setRecentId } = bookshelf
  const [active, setActive] = useState<OpenBook | null>(null)
  const [page, setPage] = useState<Page | null>(null)
  const [ready, setReady] = useState<Page | null>(null)
  const [busy, setBusy] = useState<'loading' | 'importing' | 'removing' | null>(null)
  const [failure, setFailure] = useState<keyof typeof copy | ''>('')
  const [unsaved, setUnsaved] = useState(false)
  const [progressUnavailable, setProgressUnavailable] = useState(false)
  const [contents, setContents] = useState(false)
  const [removing, setRemoving] = useState('')
  const [dragging, setDragging] = useState(false)
  const [font, setFont] = useState(readFont)
  const [typeface, setTypeface] = useState(readTypeface)
  const [typefaceOpen, setTypefaceOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const shelfHeading = useRef<HTMLHeadingElement>(null)
  const readingHeading = useRef<HTMLHeadingElement>(null)
  const removeButton = useRef<HTMLButtonElement>(null)
  const article = useRef<HTMLElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const revision = useRef(0)
  const renderedPage = useRef<Page | null>(null)
  const typographyPosition = useRef<{ page: Page; fraction: number } | null>(null)
  const operationBusy = useRef(false)
  const saveTimer = useRef<number | undefined>(undefined)
  const dragDepth = useRef(0)
  const t = (key: keyof typeof copy) => copy[key][english ? 1 : 0]

  function queuePreference(key: string, value: unknown) {
    if (!setPreference(key, value)) { setProgressUnavailable(true); return }
    if (isBrowserPreview || saveTimer.current !== undefined) return
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined
      void flushPreferences().then(() => setProgressUnavailable(false), () => setProgressUnavailable(true))
    }, 450)
  }

  function show(book: LocalBook, epub: Epub, persisted = true) {
    const saved = getPreference<Position | null>('position:' + book.id, null)
    const initial: Page = saved && epub.chapters.some(chapter => chapter.path === saved.path)
      ? { path: saved.path, fraction: Math.max(0, Math.min(1, Number(saved.fraction) || 0)), fragment: saved.fragment || '', resume: true }
      : { path: epub.readingOrder[0], fraction: 0, fragment: '' }
    if (persisted) {
      queuePreference('last-book', book.id)
      setRecentId(book.id)
    }
    setContents(false)
    setPage(initial)
    setActive({ book, epub })
    setUnsaved(!persisted)
  }

  useEffect(() => {
    if (loading) return
    setFont(readFont())
    setTypeface(readTypeface())
  }, [loading])

  useLayoutEffect(() => {
    const position = typographyPosition.current
    typographyPosition.current = null
    const viewport = scroll.current
    if (position && position.page === page && viewport) {
      viewport.scrollTop = position.fraction * (viewport.scrollHeight - viewport.clientHeight)
    }
  }, [font, typeface, page])
  useEffect(() => {
    let mounted = true
    function flush() {
      clearTimeout(saveTimer.current)
      saveTimer.current = undefined
      void flushPreferences().catch(() => { if (mounted) setProgressUnavailable(true) })
    }
    function onVisibility() { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      mounted = false
      revision.current++
      document.removeEventListener('visibilitychange', onVisibility)
      flush()
    }
  }, [])

  useEffect(() => () => { if (active) void active.epub.close().catch(() => {}) }, [active])
  useEffect(() => {
    if (visible) (active ? readingHeading : shelfHeading).current?.focus({ preventScroll: true })
  }, [visible, active])

  useEffect(() => {
    if (!visible || !active || !page || renderedPage.current === page) return
    const body = article.current
    const viewport = scroll.current
    if (!body || !viewport) return
    let current = true
    renderedPage.current = null
    body.replaceChildren()
    setReady(null)
    void active.epub.render(page.path).then(fragment => {
      if (!current) return
      body.replaceChildren(fragment)
      const target = !page.resume && page.fragment && [...body.querySelectorAll<HTMLElement>('[data-epub-id]')].find(node => node.dataset.epubId === page.fragment)
      const height = viewport.scrollHeight - viewport.clientHeight
      viewport.scrollTop = target
        ? viewport.scrollTop + target.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 24
        : height * page.fraction
      renderedPage.current = page
      setReady(page)
      const fraction = height > 0 ? viewport.scrollTop / height : 0
      if (!unsaved) queuePreference('position:' + active.book.id, { path: page.path, fragment: page.fragment, fraction })
    }).catch(error => { if (current) setFailure(error instanceof BookError ? error.code : 'invalid') })
    return () => { current = false }
  }, [active, page, visible, unsaved])

  function closeBook() {
    setActive(null)
    setPage(null)
    setContents(false)
    setUnsaved(false)
    setFailure('')
  }

  useEffect(() => {
    if (!visible || !request || loading || busy) return
    onRequestHandled(null)
    if (request === 'shelf') {
      if (active) closeBook()
    } else if (request.id !== active?.book.id) {
      void open(request)
    }
  }, [visible, request, loading, busy])

  useEffect(() => {
    if (!visible || !active) return
    function escape(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== 'Escape' || typefaceOpen) return
      event.preventDefault()
      if (contents) setContents(false)
      else if (!busy) closeBook()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [visible, active, contents, busy, typefaceOpen])

  async function open(book: LocalBook) {
    if (loading || operationBusy.current) return
    operationBusy.current = true
    const marker = revision.current
    setFailure('')
    setBusy('loading')
    try {
      const epub = await openEpub(await readBook(book), book.name)
      if (marker === revision.current) show(book, epub)
      else await epub.close()
    } catch (error) {
      if (marker === revision.current) setFailure(error instanceof BookError ? error.code : 'invalid')
    } finally {
      if (marker === revision.current) { operationBusy.current = false; setBusy(null) }
    }
  }

  async function importBook(file: File | undefined) {
    if (!file || loading || operationBusy.current) return
    operationBusy.current = true
    const marker = revision.current
    setBusy('importing')
    setFailure('')
    let reader: Epub | undefined
    try {
      if (file.size > maxBookSize) throw new BookError('size')
      reader = await openEpub(file, file.name)
      if (marker !== revision.current) return
      const book = { id: await bookId(file), title: reader.title, author: reader.author, name: file.name, added: Date.now(), file }
      if (marker !== revision.current) return
      let persisted = true
      try { await storeBook(book) } catch { persisted = false }
      if (marker !== revision.current) return
      if (persisted) setBooks(previous => [...previous.filter(entry => entry.id !== book.id), book])
      show(book, reader, persisted)
      reader = undefined
    } catch (error) {
      if (marker === revision.current) setFailure(error instanceof BookError ? error.code : 'invalid')
    } finally {
      if (reader) void reader.close().catch(() => {})
      if (marker === revision.current) { operationBusy.current = false; setBusy(null) }
    }
  }

  async function remove(id: string) {
    if (operationBusy.current) return
    operationBusy.current = true
    setBusy('removing')
    try {
      await deleteBook(id)
      queuePreference('position:' + id, null)
      if (getPreference('last-book', '') === id) queuePreference('last-book', null)
      if (recentBook?.id === id) setRecentId('')
      setBooks(previous => previous.filter(book => book.id !== id))
    } catch { setFailure('storage') }
    finally { setRemoving(''); setBusy(null); operationBusy.current = false }
  }

  function navigate(target: Location) {
    setFailure('')
    setPage({ ...target, fraction: 0 })
    setContents(false)
    scroll.current?.focus({ preventScroll: true })
  }

  function savePosition() {
    const viewport = scroll.current
    if (!visible || unsaved || !active || !page || page !== ready || !viewport?.clientHeight) return
    const height = viewport.scrollHeight - viewport.clientHeight
    const fraction = height > 0 ? viewport.scrollTop / height : 0
    queuePreference('position:' + active.book.id, { path: page.path, fragment: page.fragment, fraction })
  }

  function followLink(event: MouseEvent<HTMLElement>) {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-epub-path]')
    if (!link?.dataset.epubPath) return
    event.preventDefault()
    navigate({ path: link.dataset.epubPath, fragment: link.dataset.epubFragment ?? '' })
  }

  function dropFile(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    event.stopPropagation()
    dragDepth.current = 0
    setDragging(false)
    const files = [...event.dataTransfer.files]
    void importBook(files.find(file => file.name.toLowerCase().endsWith('.epub')) ?? files[0])
  }

  const order = active?.epub.readingOrder ?? []
  const current = page ? order.indexOf(page.path) : -1
  const entries = active?.epub.contents.length ? active.epub.contents : active?.epub.chapters.map((chapter, index) => ({ ...chapter, label: chapter.label || t('chapter') + ' ' + (index + 1), fragment: '', depth: 0 }))
  const currentEntry = entries?.find(entry => entry.path === page?.path && entry.fragment === page.fragment)
    ?? entries?.find(entry => entry.path === page?.path)
  const label = currentEntry?.label
  const move = (by: number) => {
    const index = current < 0 ? (by > 0 ? 0 : -1) : current + by
    if (order[index]) navigate({ path: order[index], fragment: '' })
  }
  function rememberTypographyPosition() {
    const viewport = scroll.current
    if (!viewport || !page || ready !== page) return
    const height = viewport.scrollHeight - viewport.clientHeight
    typographyPosition.current = { page, fraction: height > 0 ? viewport.scrollTop / height : 0 }
  }

  function resizeFont(by: number) {
    const next = Math.min(30, Math.max(14, font + by))
    if (next === font) return
    rememberTypographyPosition()
    setFont(next)
    queuePreference('font', next)
  }

  function changeTypeface(value: string) {
    const next = typefaceOptions.find(option => option === value)
    if (!next || next === typeface) return
    rememberTypographyPosition()
    setTypeface(next)
    queuePreference('typeface', next)
  }

  const sortedBooks = [...books].sort((left, right) => right.added - left.added)
  const currentOperation = loading ? 'loading' : busy
  const bookBeingRemoved = books.find(book => book.id === removing)
  const selectFile = () => input.current?.click()

  return <section className="reader" aria-label={active ? t('title') : t('shelf')} hidden={!visible} data-dragging={dragging}
    onDragEnter={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); dragDepth.current++; setDragging(true) } }}
    onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' } }}
    onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false) }}
    onDrop={dropFile}>
    <input ref={input} type="file" accept=".epub,application/epub+zip" hidden onChange={event => { void importBook(event.target.files?.[0]); event.target.value = '' }} />
    {active ? <header className="reader-toolbar">
      <Button type="button" variant="ghost" onClick={closeBook} disabled={Boolean(busy)} title={t('back') + ' · Esc'} aria-label={t('back')}>
        <ArrowLeft /><span>{t('shelf')}</span>
      </Button>
      <div className="reader-toolbar-book">
        <h1 ref={readingHeading} tabIndex={-1} title={active.book.title}>{active.book.title}</h1>
        {active.book.author && <p title={active.book.author}>{active.book.author}</p>}
      </div>
      <Select value={typeface} onValueChange={changeTypeface} onOpenChange={setTypefaceOpen}>
        <SelectTrigger size="sm" className="reader-typeface-trigger" aria-label={t('typeface')} title={t('typeface')}>
          <Type aria-hidden="true" /><SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="end">
          {typefaceOptions.map(option => <SelectItem key={option} value={option}>
            <span data-reader-typeface={option}>{typefaces[option][english ? 1 : 0]}</span>
          </SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="button" variant={contents ? 'secondary' : 'outline'} size="sm" className="reader-contents-toggle"
        onClick={() => setContents(value => !value)} aria-expanded={contents} aria-controls={contents ? 'reader-contents' : undefined} aria-label={t('contents')}>
        <List /><span>{t('contents')}</span>
      </Button>
    </header> : <header className="desk-page-header reader-shelf-header desk-surface">
      <div className="min-w-0">
        <h1 id="shelf-heading" className="desk-title" ref={shelfHeading} tabIndex={-1}>{t('shelf')}</h1>
        <p>{t('private')}</p>
      </div>
      {(books.length > 0 || libraryError) && <Button type="button" onClick={selectFile} disabled={Boolean(currentOperation)}><Plus />{t('import')}</Button>}
    </header>}
    {libraryError && !active && <div className="reader-note" role="alert">{t('library')}</div>}
    {failure && <div className="reader-note" role="alert">{t(failure)}</div>}
    {unsaved && <div className="reader-note" role="alert">{t('storage')} {t('session')}</div>}
    {(progressUnavailable || progressError) && <div className="reader-note" role="alert">{t('progress')}</div>}
    {currentOperation && <div className="reader-note" role="status"><LoaderCircle className="size-4 animate-spin" />{t(currentOperation)}</div>}
    {!active && <div className="reader-shelf workbench-scroll">
      {recentBook && <section className="reader-feature desk-surface" aria-labelledby="recent-book-heading">
        <div className="folio-book" aria-hidden="true"><BookOpen /><span>EPUB</span></div>
        <div className="reader-feature-meta">
          <p>{t('last')}</p>
          <h2 id="recent-book-heading" title={recentBook.title}>{recentBook.title}</h2>
          {recentBook.author && <p>{recentBook.author}</p>}
        </div>
        <Button type="button" onClick={() => void open(recentBook)} disabled={Boolean(busy)}>{t('resume')}<ArrowRight /></Button>
      </section>}
      {sortedBooks.length > 0 && <section className="reader-collection desk-surface" aria-labelledby="reader-collection-heading">
        <h2 id="reader-collection-heading">{t('collection')} <span>{sortedBooks.length}</span></h2>
        <ul className="reader-books">
          {sortedBooks.map(book => <li key={book.id}>
            <button type="button" className="reader-book" title={book.title} disabled={Boolean(busy)}
              onClick={() => void open(book)} aria-label={t('open') + ' · ' + book.title}>
              <span className="desk-icon-tile"><BookOpen aria-hidden="true" /></span>
              <span className="reader-book-copy"><strong>{book.title}</strong>{book.author && <small>{book.author}</small>}</span>
              <ChevronRight aria-hidden="true" />
            </button>
            <Button type="button" variant="ghost" size="icon-sm" className="reader-book-remove" disabled={Boolean(busy)} aria-label={t('remove') + ' · ' + book.title}
              title={t('remove')} onClick={event => { removeButton.current = event.currentTarget; setRemoving(book.id) }}><Trash2 /></Button>
          </li>)}
        </ul>
      </section>}
      {!sortedBooks.length && !currentOperation && !libraryError && <section className="reader-empty desk-surface" aria-labelledby="reader-empty-title">
        <span className="reader-empty-icon" aria-hidden="true"><Upload /></span>
        <h2 id="reader-empty-title">{t('empty')}</h2>
        <p>{t('drop')}</p>
        <Button type="button" onClick={selectFile}><Plus />{t('import')}</Button>
        <small>{t('limits')}</small>
      </section>}
    </div>}
    <Dialog open={Boolean(bookBeingRemoved) && visible} onOpenChange={open => { if (!open && busy !== 'removing') setRemoving('') }}>
      <DialogContent showCloseButton={false} onCloseAutoFocus={event => {
        event.preventDefault()
        const target = removeButton.current?.isConnected ? removeButton.current : shelfHeading.current
        target?.focus()
      }}>
        <DialogHeader>
          <DialogTitle>{t('remove')}</DialogTitle>
          <DialogDescription>{bookBeingRemoved?.title} · {t('removeCopy')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy === 'removing'} onClick={() => setRemoving('')}>{t('cancel')}</Button>
          <Button type="button" variant="destructive" disabled={Boolean(busy)} onClick={() => void remove(removing)}>{t(busy === 'removing' ? 'removing' : 'remove')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {active && page && <>
      <section className="reader-stage" data-contents={contents}>
        {contents && <nav className="reader-contents workbench-scroll" aria-label={t('contents')} id="reader-contents">
          <h2>{t('contents')}</h2>
          {entries?.map((entry, index) => <button key={index} type="button" style={{ paddingInlineStart: 12 + Math.min(entry.depth, 6) * 12 }}
            aria-current={entry === currentEntry ? 'location' : undefined}
            onClick={() => navigate(entry)}>{entry.label}</button>)}
        </nav>}
        <div ref={scroll} tabIndex={0} className="reader-scroll workbench-scroll" aria-label={label || t('title')} onScroll={savePosition}
          onKeyDown={event => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target !== event.currentTarget) return
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1) }
          }}>
          {ready !== page && !failure && <p className="reader-chapter-loading" role="status">{t('loading')}</p>}
          <article ref={article} className="reader-article" lang={active.epub.language || undefined} data-reader-typeface={typeface} style={{ fontSize: font }} onClick={followLink} />
        </div>
      </section>
      <footer className="reader-footer">
        <div className="reader-pagination">
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t('prev')} title={t('prev')} disabled={current <= 0} onClick={() => move(-1)}><ChevronLeft /></Button>
          <div className="reader-location" title={label || undefined}>{label && <span>{label}</span>}{current >= 0 && <small>{current + 1} / {order.length}</small>}</div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t('next')} title={t('next')} disabled={current >= order.length - 1} onClick={() => move(1)}><ChevronRight /></Button>
        </div>
        <div className="reader-font" role="group" aria-label={t('font')}>
          <Button variant="ghost" size="icon-sm" aria-label={t('smaller')} title={t('smaller')} disabled={font <= 14} onClick={() => resizeFont(-1)}>A−</Button>
          <span className="reader-font-value" aria-label={t('font') + ' ' + font}>{font}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t('larger')} title={t('larger')} disabled={font >= 30} onClick={() => resizeFont(1)}>A+</Button>
        </div>
      </footer>
    </>}
  </section>
}
