import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, BookOpen, CircleDot, LibraryBig, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { WorkspaceFrame, type WorkspaceView } from '@/components/workspace-frame'
import { useWorkspaceLocale } from '@/locale'
import { useBookshelf } from '@/reader/bookshelf'
import type { LocalBook } from '@/reader/library'
import { useCindyTheme } from '@/theme'
import './index.css'
import './workspace.css'

const IssueWorkbench = lazy(() => import('@/issue-workbench').then(module => ({ default: module.IssueWorkbench })))
const Reader = lazy(() => import('@/reader/reader').then(module => ({ default: module.Reader })))

function Overview({ english, recentBook, bookCount, bookshelfLoading, libraryError, onNavigate, onResume }: {
  english: boolean; recentBook?: LocalBook; bookCount: number; bookshelfLoading: boolean; libraryError: boolean
  onNavigate: (view: WorkspaceView) => void; onResume: (book: LocalBook) => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  return <section className="desk-overview workbench-scroll" aria-labelledby="overview-heading">
    <div className="overview-inner">
      <div className="overview-board desk-surface">
        <header className="overview-heading">
          <h1 id="overview-heading" className="desk-title" ref={heading} tabIndex={-1}>{english ? 'Overview' : '概览'}</h1>
        </header>
        <div className="overview-grid">
          <section className="overview-feature" aria-labelledby="overview-reading">
            <div className="overview-feature-heading"><BookOpen aria-hidden="true" /><h2 id="overview-reading">{recentBook ? (english ? 'Continue reading' : '继续阅读') : (english ? 'Offline reading' : '离线阅读')}</h2></div>
            <div className="overview-feature-body">
              <div className="folio-book" aria-hidden="true"><BookOpen /><span>EPUB</span></div>
              <div className="overview-feature-copy">
                {bookshelfLoading ? <p role="status">{english ? 'Opening bookshelf…' : '正在打开书架…'}</p>
                  : recentBook ? <>
                    <h3 title={recentBook.title}>{recentBook.title}</h3>
                    {recentBook.author && <p>{recentBook.author}</p>}
                    <Button type="button" onClick={() => onResume(recentBook)}>{english ? 'Resume book' : '接着读'}<ArrowRight /></Button>
                  </> : <>
                    <h3>{english ? 'Your EPUBs, on this device' : '在本机阅读 EPUB'}</h3>
                    <p>{libraryError
                      ? (english ? 'The local bookshelf could not be loaded.' : '暂时无法读取本机书架。')
                      : (english ? 'Import a book from the bookshelf to start reading.' : '从书架导入电子书，即可离线阅读。')}</p>
                    <Button type="button" onClick={() => onNavigate('books')}>{english ? 'Open bookshelf' : '打开书架'}<ArrowRight /></Button>
                  </>}
              </div>
            </div>
          </section>
          <div className="overview-shortcuts">
            <button type="button" className="overview-shortcut" onClick={() => onNavigate('issues')}>
              <span className="desk-icon-tile"><CircleDot aria-hidden="true" /></span>
              <span><strong>GitHub Issues</strong><small>{english ? 'Browse and manage issues' : '浏览和管理仓库 Issue'}</small></span>
              <ArrowRight aria-hidden="true" />
            </button>
            <button type="button" className="overview-shortcut" onClick={() => onNavigate('books')}>
              <span className="desk-icon-tile"><LibraryBig aria-hidden="true" /></span>
              <span><strong>{english ? 'Bookshelf' : '书架'}</strong><small>{bookshelfLoading || libraryError ? 'EPUB' : english ? bookCount + (bookCount === 1 ? ' local book' : ' local books') : '本机藏书 · ' + bookCount + ' 本'}</small></span>
              <ArrowRight aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
}

function App() {
  const theme = useCindyTheme()
  const english = useWorkspaceLocale()
  const bookshelf = useBookshelf()
  const [view, setView] = useState<WorkspaceView>('overview')
  const [openedIssues, setOpenedIssues] = useState(false)
  const [openedBooks, setOpenedBooks] = useState(false)
  const [readerRequest, setReaderRequest] = useState<LocalBook | 'shelf' | null>(null)

  function navigate(next: WorkspaceView) {
    if (next === 'issues') setOpenedIssues(true)
    if (next === 'books') setOpenedBooks(true)
    setReaderRequest(next === 'books' ? 'shelf' : null)
    setView(next)
  }

  function resume(book: LocalBook) {
    setReaderRequest(book)
    setOpenedBooks(true)
    setView('books')
  }

  const opening = <p className="desk-loading" role="status"><LoaderCircle className="size-4 animate-spin" />{english ? 'Opening…' : '正在打开…'}</p>
  return <TooltipProvider>
    <WorkspaceFrame english={english} view={view} onNavigate={navigate}>
      {view === 'overview' && <Overview english={english} recentBook={bookshelf.recentBook} bookCount={bookshelf.books.length}
        bookshelfLoading={bookshelf.loading} libraryError={bookshelf.libraryError} onNavigate={navigate} onResume={resume} />}
      {openedIssues && <Suspense fallback={view === 'issues' ? opening : null}><IssueWorkbench visible={view === 'issues'} /></Suspense>}
      {openedBooks && <Suspense fallback={view === 'books' ? opening : null}><Reader visible={view === 'books'} english={english}
        bookshelf={bookshelf} request={readerRequest} onRequestHandled={setReaderRequest} /></Suspense>}
    </WorkspaceFrame>
    <Toaster theme={theme} position="bottom-right" />
  </TooltipProvider>
}

createRoot(document.getElementById('root')!).render(<App />)
