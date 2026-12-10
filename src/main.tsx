import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, BookOpen, CircleDot, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { WorkspaceFrame, type WorkspaceView } from '@/components/workspace-frame'
import { useWorkspaceLocale } from '@/locale'
import { useBookshelf } from '@/reader/bookshelf'
import type { LocalBook } from '@/reader/library'
import { useCindyTheme } from '@/theme'
import '@fontsource-variable/geist'
import './index.css'
import './workspace.css'

const IssueWorkbench = lazy(() => import('@/issue-workbench').then(module => ({ default: module.IssueWorkbench })))
const Reader = lazy(() => import('@/reader/reader').then(module => ({ default: module.Reader })))

function Overview({ english, recentBook, onNavigate, onResume }: {
  english: boolean; recentBook?: LocalBook; onNavigate: (view: WorkspaceView) => void; onResume: (book: LocalBook) => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  return <section className="desk-overview workbench-scroll" aria-labelledby="overview-heading">
    <div className="overview-inner">
      <header className="overview-intro">
        <div className="overview-heading">
          <h1 id="overview-heading" ref={heading} tabIndex={-1}>{english ? 'Your workspace' : '页间工作台'}</h1>
          <p>{english ? 'Track GitHub issues and pick up where you left off in your EPUBs.' : '跟进 GitHub Issues，续读本机 EPUB。'}</p>
        </div>
        <div className="overview-art" aria-hidden="true">
          <div className="overview-art-book"><span /><span /><span /></div>
          <div className="overview-art-issue"><CircleDot /><span /><span /></div>
        </div>
      </header>
      <div className="overview-modules">
        <section className="overview-module" aria-labelledby="overview-issues">
          <span className="overview-module-icon" aria-hidden="true"><CircleDot /></span>
          <div>
            <h2 id="overview-issues">GitHub Issues</h2>
            <p>{english ? 'Filter requests across repositories, join discussions, and hand issues off to Cindy for analysis.' : '跨仓库筛选反馈、参与讨论，或把 Issue 交给 Cindy 分析。'}</p>
          </div>
          <div className="overview-module-actions">
            <Button type="button" onClick={() => onNavigate('issues')}>{english ? 'Open Issues' : '打开 Issues'}<ArrowRight /></Button>
          </div>
        </section>
        <section className="overview-module overview-module-books" aria-labelledby="overview-books">
          <span className="overview-module-icon" aria-hidden="true"><BookOpen /></span>
          <div>
            <h2 id="overview-books">{english ? 'EPUB bookshelf' : 'EPUB 书架'}</h2>
            {recentBook ? <p className="overview-recent"><span>{english ? 'Last read' : '上次阅读'}</span><strong title={recentBook.title}>{recentBook.title}</strong></p>
              : <p>{english ? 'Import an EPUB to read offline. Your books and reading progress stay on this device.' : '导入 EPUB 离线阅读，书籍和阅读进度保存在本机。'}</p>}
          </div>
          <div className="overview-module-actions">
            {recentBook && <Button type="button" onClick={() => onResume(recentBook)}>{english ? 'Continue reading' : '继续阅读'}<ArrowRight /></Button>}
            <Button type="button" variant={recentBook ? 'ghost' : 'default'} onClick={() => onNavigate('books')}>
              {english ? 'Open bookshelf' : '打开书架'}{!recentBook && <ArrowRight />}
            </Button>
          </div>
        </section>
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
      {view === 'overview' && <Overview english={english} recentBook={bookshelf.recentBook} onNavigate={navigate} onResume={resume} />}
      {openedIssues && <Suspense fallback={view === 'issues' ? opening : null}><IssueWorkbench visible={view === 'issues'} /></Suspense>}
      {openedBooks && <Suspense fallback={view === 'books' ? opening : null}><Reader visible={view === 'books'} english={english}
        bookshelf={bookshelf} request={readerRequest} onRequestHandled={setReaderRequest} /></Suspense>}
    </WorkspaceFrame>
    <Toaster theme={theme} position="bottom-right" />
  </TooltipProvider>
}

createRoot(document.getElementById('root')!).render(<App />)
