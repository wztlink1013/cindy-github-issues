import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { CircleDot, GripVertical, LayoutGrid, LibraryBig, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const navigation = [
  { id: 'overview', label: ['概览', 'Overview'], icon: LayoutGrid },
  { id: 'issues', label: ['Issues', 'Issues'], icon: CircleDot },
  { id: 'books', label: ['书架', 'Bookshelf'], icon: LibraryBig },
] as const
export type WorkspaceView = typeof navigation[number]['id']

const preferenceKey = 'folio-desk:sidebar'
const collapsedWidth = 56
const narrowestWidth = 152
const widestWidth = 288
const defaultWidth = 180

type Sidebar = { collapsed: boolean; width: number }
type Resize = { pointerId: number; startX: number; startWidth: number }

function clampWidth(width: number) {
  return Math.min(widestWidth, Math.max(narrowestWidth, Math.round(width)))
}

function readSidebar(): Sidebar {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) ?? 'null') as Partial<Sidebar> | null
    const width = typeof saved?.width === 'number' && Number.isFinite(saved.width) ? clampWidth(saved.width) : defaultWidth
    return { collapsed: saved?.collapsed === true, width }
  } catch {
    return { collapsed: false, width: defaultWidth }
  }
}

function draggedWidth(resize: Resize, clientX: number) {
  const width = resize.startWidth + clientX - resize.startX
  return width < (collapsedWidth + narrowestWidth) / 2 ? collapsedWidth : clampWidth(width)
}

export function WorkspaceFrame({ english, view, onNavigate, children }: {
  english: boolean; view: WorkspaceView; onNavigate: (view: WorkspaceView) => void; children: ReactNode
}) {
  const [sidebar, setSidebar] = useState(readSidebar)
  const [previewWidth, setPreviewWidth] = useState<number | null>(null)
  const resize = useRef<Resize | null>(null)
  const width = previewWidth ?? (sidebar.collapsed ? collapsedWidth : sidebar.width)
  const collapsed = width === collapsedWidth
  const toggleLabel = english
    ? sidebar.collapsed ? 'Expand sidebar' : 'Collapse sidebar'
    : sidebar.collapsed ? '展开侧栏' : '收起侧栏'

  useEffect(() => {
    try { localStorage.setItem(preferenceKey, JSON.stringify(sidebar)) } catch { /* The layout still works for this visit. */ }
  }, [sidebar])

  function applyWidth(nextWidth: number) {
    setSidebar(previous => nextWidth === collapsedWidth
      ? { ...previous, collapsed: true }
      : { collapsed: false, width: clampWidth(nextWidth) })
  }

  function toggleSidebar() {
    setSidebar(previous => ({ ...previous, collapsed: !previous.collapsed }))
  }

  function beginResize(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || resize.current) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    resize.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width }
    setPreviewWidth(width)
  }

  function moveResize(event: PointerEvent<HTMLDivElement>) {
    if (resize.current?.pointerId === event.pointerId) setPreviewWidth(draggedWidth(resize.current, event.clientX))
  }

  function endResize(event: PointerEvent<HTMLDivElement>, commit = false) {
    if (resize.current?.pointerId !== event.pointerId) return
    if (commit) applyWidth(draggedWidth(resize.current, event.clientX))
    resize.current = null
    setPreviewWidth(null)
  }

  function resizeWithKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (resize.current) {
      if (event.key === 'Escape') {
        const { pointerId } = resize.current
        resize.current = null
        setPreviewWidth(null)
        event.currentTarget.releasePointerCapture(pointerId)
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    switch (event.key) {
      case 'ArrowLeft': applyWidth(width <= narrowestWidth ? collapsedWidth : width - 12); break
      case 'ArrowRight': applyWidth(width + 12); break
      case 'Home': applyWidth(collapsedWidth); break
      case 'End': applyWidth(widestWidth); break
      case 'Enter': toggleSidebar(); break
      default: return
    }
    event.preventDefault()
  }

  return <div className="desk-shell" style={{ '--desk-sidebar-width': width + 'px' } as CSSProperties}
    data-sidebar-collapsed={collapsed} data-resizing={previewWidth !== null}>
    <header className="desk-sidebar" id="desk-sidebar">
      <div className="desk-sidebar-group desk-surface">
        <div className="desk-sidebar-top">
          <div className="desk-brand">
            <span className="folio-mark" aria-hidden="true" />
            <span className="desk-wordmark">{english ? 'Folio Desk' : '页间'}{!english && <small lang="en">Folio Desk</small>}</span>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="desk-sidebar-toggle" onClick={toggleSidebar}
                aria-label={toggleLabel} aria-expanded={!sidebar.collapsed} aria-controls="desk-sidebar">
                {sidebar.collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={6}>{toggleLabel}</TooltipContent>
          </Tooltip>
        </div>
        <nav className="desk-nav" aria-label={english ? 'Workspace navigation' : '工作台导航'}>
          {navigation.map(({ id, label, icon: Icon }) => {
            const name = label[english ? 1 : 0]
            return <Tooltip key={id}>
              <TooltipTrigger asChild>
                <button type="button" aria-current={view === id ? 'page' : undefined} aria-label={name} onClick={() => onNavigate(id)}>
                  <Icon aria-hidden="true" /><span className="desk-nav-label">{name}</span>
                </button>
              </TooltipTrigger>
              {collapsed && <TooltipContent className="desk-nav-tooltip" side="right" sideOffset={8}>{name}</TooltipContent>}
            </Tooltip>
          })}
        </nav>
      </div>
      <div className="desk-resizer" role="separator" tabIndex={0} aria-orientation="vertical" aria-controls="desk-sidebar"
        aria-label={english ? 'Sidebar width' : '侧栏宽度'} aria-valuemin={collapsedWidth} aria-valuemax={widestWidth} aria-valuenow={width}
        aria-valuetext={collapsed ? (english ? 'Collapsed' : '已收起') : width + (english ? ' pixels' : ' 像素')}
        title={english ? 'Drag to resize. Double-click to reset.' : '拖动调宽度，双击恢复默认'}
        onPointerDown={beginResize} onPointerMove={moveResize} onPointerUp={event => endResize(event, true)}
        onPointerCancel={endResize} onLostPointerCapture={endResize} onDoubleClick={() => applyWidth(defaultWidth)} onKeyDown={resizeWithKeys}>
        <GripVertical aria-hidden="true" />
      </div>
    </header>
    <main className="desk-stage">{children}</main>
  </div>
}
