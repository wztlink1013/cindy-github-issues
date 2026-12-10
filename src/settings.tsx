import { createRoot } from 'react-dom/client'
import { useWorkspaceLocale } from '@/locale'
import { useCindyTheme } from '@/theme'
import '@fontsource-variable/geist'
import './index.css'
import './workspace.css'

function Settings() {
  useCindyTheme()
  const english = useWorkspaceLocale()
  return <main className="desk-settings">
    <header className="desk-brand">
      <span className="folio-mark" aria-hidden="true" />
      <div><h1>{english ? 'Folio Desk' : '页间'}</h1><p>{english ? 'GitHub Issues and offline reading' : 'GitHub Issues 与离线阅读'}</p></div>
    </header>
    <section className="desk-settings-section" aria-labelledby="settings-github">
      <div>
        <h2 id="settings-github">GitHub CLI</h2>
        <p>{english ? 'Issues uses the active account in your local GitHub CLI.' : 'Issues 使用本机 GitHub CLI 的当前账号。'}</p>
      </div>
      <div className="desk-settings-command">{english ? 'Sign in' : '登录账号'}<code>gh auth login --hostname github.com</code></div>
      <div className="desk-settings-command">{english ? 'Check connection' : '查看状态'}<code>gh auth status --hostname github.com</code></div>
    </section>
    <section className="desk-settings-section" aria-labelledby="settings-bookshelf">
      <div>
        <h2 id="settings-bookshelf">{english ? 'EPUB bookshelf' : 'EPUB 书架'}</h2>
        <p>{english ? 'Your books and reading progress stay on this device. You can read while signed out of GitHub.' : '书籍和阅读进度保存在本机。书架无需登录 GitHub。'}</p>
      </div>
    </section>
  </main>
}

createRoot(document.getElementById('root')!).render(<Settings />)
