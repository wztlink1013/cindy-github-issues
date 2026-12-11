import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { FolderGit2, LoaderCircle, Plus, RefreshCw, Search, Star, X } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage, getDefaultRepository, saveRepositories, type Account, type FullIssue, type GitHubClient, type Reporter, type Repository, type RepositorySelection } from '@/github'
import './repository-picker.css'

const roles = { admin: '管理员', maintain: '维护', push: '写入', triage: '分流', pull: '读取', unknown: '角色未知' }
let repoCache: { accountId: number; time: number; items: Repository[] } | undefined

type DialogProps = RepositorySelection & { client: GitHubClient; account: Account; busy: boolean; report: Reporter }

export function ChooseRepositories({ account, busy, onSaved, ...props }: DialogProps & { onSaved: (selection: RepositorySelection) => void }) {
  const [open, setOpen] = useState(false)
  const saving = useRef(false)
  return (
    <Dialog open={open} onOpenChange={value => { if (!saving.current) setOpen(value) }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={busy}><FolderGit2 />选择仓库</Button>
      </DialogTrigger>
      {open && <RepositoryPicker key={account.id} {...props} account={account} saving={saving} onClose={() => setOpen(false)}
        onSaved={repos => { onSaved(repos); setOpen(false) }} />}
    </Dialog>
  )
}

function RepositoryPicker({ client, account, repositories, defaultRepository, preferredOwners, report, saving, onSaved, onClose }: Omit<DialogProps, 'busy'> & {
  saving: { current: boolean }; onSaved: (selection: RepositorySelection) => void; onClose: () => void
}) {
  const cached = useRef(repoCache?.accountId === account.id && Date.now() - repoCache.time < 300000 ? repoCache : undefined).current
  const observed = useRef(new Map(cached?.items.map(repo => [repo.name.toLowerCase(), repo])))
  const nextPage = useRef(1)
  const generation = useRef(0)
  const loading = useRef(false)
  const search = useRef<HTMLInputElement>(null)
  const ownerSearch = useRef<HTMLInputElement>(null)
  const ownerButton = useRef<HTMLButtonElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [ownersDraft, setOwnersDraft] = useState(() => new Set(preferredOwners))
  const [showAllOwners, setShowAllOwners] = useState(false)
  const [editingOwners, setEditingOwners] = useState(false)
  const [ownerQuery, setOwnerQuery] = useState('')
  const [view, setView] = useState<'catalog' | 'selected'>('catalog')
  const [selection, setSelection] = useState(() => ({
    draft: new Map(repositories.map(repo => [repo.name.toLowerCase(), repo])),
    defaultKey: defaultRepository.toLowerCase(),
  }))
  const { draft, defaultKey } = selection
  const [found, setFound] = useState(cached?.items ?? [])
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>(cached ? 'done' : 'loading')
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function list(refresh = false) {
    if (loading.current || saving.current) return
    if (refresh) {
      repoCache = undefined
      nextPage.current = 1
      observed.current.clear()
      setFound([])
    }
    const request = ++generation.current
    loading.current = true
    setStatus('loading')
    setError('')
    try {
      while (request === generation.current) {
        const page = await client.request('repositories', { accountId: account.id, page: nextPage.current })
        if (request !== generation.current) return
        for (const repo of page.items) observed.current.set(repo.name.toLowerCase(), repo)
        nextPage.current++
        const items = [...observed.current.values()]
        setFound(items)
        if (!page.hasNext) {
          repoCache = { accountId: account.id, time: Date.now(), items }
          setStatus('done')
          return
        }
      }
    } catch (cause) {
      if (request === generation.current && !report(cause)) {
        setError(errorMessage(cause))
        setStatus('error')
      }
    } finally {
      if (request === generation.current) loading.current = false
    }
  }

  useEffect(() => {
    if (!cached) void list()
    return () => { generation.current++ }
    // The dialog mounts with a fixed account and its initial cache snapshot.
  }, [])

  const catalog = useMemo(() => {
    const combined = new Map(repositories.map(repo => [repo.name.toLowerCase(), repo]))
    for (const repo of found) combined.set(repo.name.toLowerCase(), repo)
    return [...combined.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [found, repositories])

  const owners = useMemo(() => {
    const entries = new Map([...ownersDraft].map(name => [name, name]))
    for (const repo of catalog) entries.set(repo.owner.toLowerCase(), repo.owner)
    return [...entries.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [catalog, ownersDraft])
  const ownerFilterActive = ownersDraft.size > 0 && !showAllOwners
  const ownerKeyword = ownerQuery.trim().toLowerCase()
  const matchingOwners = owners.filter(([key]) => key.includes(ownerKeyword))
  const orderedOwners = matchingOwners.sort(([a], [b]) => Number(ownersDraft.has(b)) - Number(ownersDraft.has(a)))

  const groups = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const batches = new Map<string, Repository[]>()
    for (const repo of catalog) {
      if (ownerFilterActive && !ownersDraft.has(repo.owner.toLowerCase())) continue
      if (!words.every(word => repo.name.toLowerCase().includes(word))) continue
      const title = (repo.organization ? '组织' : '个人') + ' · ' + repo.owner
      const batch = batches.get(title) ?? []
      batch.push(repo)
      batches.set(title, batch)
    }
    return [...batches.entries()]
  }, [catalog, query, ownerFilterActive, ownersDraft])

  const matchCount = groups.reduce((count, [, repos]) => count + repos.length, 0)
  const chosen = [...draft.entries()]
  const defaultName = draft.get(defaultKey)?.name
  const filtered = Boolean(query.trim()) || ownerFilterActive

  useEffect(() => { if (results.current) results.current.scrollTop = 0 }, [query, ownersDraft, showAllOwners])
  useEffect(() => { if (editingOwners && view === 'catalog') ownerSearch.current?.focus() }, [editingOwners, view])

  function toggleOwner(key: string, checked: boolean) {
    setOwnersDraft(current => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
    setShowAllOwners(false)
  }

  function openOwners() {
    setOwnerQuery('')
    setEditingOwners(true)
  }

  function closeOwners() {
    setEditingOwners(false)
    ownerButton.current?.focus()
  }

  function toggle(repo: Repository, checked: boolean) {
    setSelection(current => {
      const updated = new Map(current.draft)
      const key = repo.name.toLowerCase()
      if (checked) updated.set(key, repo)
      else updated.delete(key)
      return { draft: updated, defaultKey: updated.has(current.defaultKey) ? current.defaultKey : (updated.keys().next().value ?? '') }
    })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    saving.current = true
    setSubmitting(true)
    setSaveError('')
    try {
      const repos = [...draft].map(([key, value]) => observed.current.get(key) ?? value)
      const next = { repositories: repos, defaultRepository: getDefaultRepository(repos, defaultKey), preferredOwners: [...ownersDraft] }
      await saveRepositories(client, account, next)
      onSaved(next)
    } catch (cause) {
      if (!report(cause)) setSaveError(errorMessage(cause))
    } finally {
      saving.current = false
      setSubmitting(false)
    }
  }

  return (
    <DialogContent className="repo-picker" showCloseButton={!submitting}
      onEscapeKeyDown={event => { if (editingOwners && view === 'catalog') { event.preventDefault(); closeOwners() } }}
      onOpenAutoFocus={event => { event.preventDefault(); search.current?.focus() }}>
      <DialogHeader className="repo-picker-heading">
        <DialogTitle>选择仓库</DialogTitle>
        <DialogDescription>勾选要跟进的仓库，在已选列表里管理默认仓库。</DialogDescription>
      </DialogHeader>
      <form className="repo-picker-form" onSubmit={save} data-view={view}>
        <div className="repo-picker-switch" role="group" aria-label="仓库视图">
          <Button type="button" size="sm" variant="ghost" aria-pressed={view === 'catalog'} onClick={() => setView('catalog')}>仓库列表</Button>
          <Button type="button" size="sm" variant="ghost" aria-pressed={view === 'selected'} onClick={() => setView('selected')}>已选仓库 · {draft.size}</Button>
        </div>
        <div className="repo-picker-body">
          <section className="repo-picker-catalog" aria-label="全部仓库">
            <div className="repo-picker-filters">
              <div className="repo-picker-search">
                <Search aria-hidden="true" />
                <Input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
                  aria-label="搜索仓库" placeholder="搜索仓库名或所有者" />
              </div>
              <Button ref={ownerButton} type="button" variant="outline" aria-expanded={editingOwners} aria-controls="repo-picker-owners"
                aria-label="筛选仓库所有者" disabled={submitting} onClick={editingOwners ? closeOwners : openOwners}>
                {ownerFilterActive ? '所有者 · ' + ownersDraft.size : '全部所有者'}
              </Button>
            </div>
            <div className="repo-picker-status">
              <span role="status">{status === 'loading' && '正在加载 · '}{filtered ? '匹配 ' + matchCount + ' / ' + catalog.length : '共 ' + catalog.length + ' 个仓库'}</span>
              {query.trim() && <Button type="button" size="sm" variant="ghost" onClick={() => { setQuery(''); search.current?.focus() }}>清除搜索</Button>}
              {ownersDraft.size > 0 && <Button type="button" size="sm" variant="ghost" disabled={submitting || editingOwners}
                onClick={() => setShowAllOwners(current => !current)}>{showAllOwners ? '恢复常看' : '查看全部'}</Button>}
              <Button type="button" size="sm" variant="ghost" disabled={submitting || status === 'loading'}
                onClick={() => void list(status === 'done')}><RefreshCw className={status === 'loading' ? 'animate-spin' : undefined} />{status === 'error' ? '继续加载' : '刷新列表'}</Button>
            </div>
            <section id="repo-picker-owners" aria-label="常看所有者" className="repo-picker-owner-panel" hidden={!editingOwners}>
              <div className="repo-picker-owner-heading">
                <strong>常看所有者 · {ownersDraft.size}</strong>
                <Button type="button" size="sm" variant="ghost" onClick={closeOwners}>返回仓库</Button>
              </div>
              <Input ref={ownerSearch} type="search" value={ownerQuery} onChange={event => setOwnerQuery(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
                aria-label="搜索所有者" placeholder="搜索个人账号或组织" />
              <div className="repo-picker-owner-list workbench-scroll">
                {orderedOwners.map(([key, name]) => <Label key={key} className="repo-picker-row" data-checked={ownersDraft.has(key)}>
                  <Checkbox aria-label={name} checked={ownersDraft.has(key)} disabled={submitting}
                    onCheckedChange={checked => toggleOwner(key, checked === true)} />
                  <span className="repo-picker-name">{name}</span>
                </Label>)}
                {!matchingOwners.length && <p className="repo-picker-owner-label">{status === 'loading' ? '正在加载所有者…' : '没有匹配的所有者'}</p>}
              </div>
              <div className="repo-picker-owner-footer">
                <span>保存选择后，下次默认使用。未勾选时显示全部。</span>
                {ownersDraft.size > 0 && <Button type="button" size="sm" variant="ghost" disabled={submitting}
                  onClick={() => { setOwnersDraft(new Set()); setShowAllOwners(false) }}>清空常看</Button>}
              </div>
            </section>
            <div ref={results} className="repo-picker-results workbench-scroll" hidden={editingOwners} aria-busy={status === 'loading'}>
              {error && <Alert variant="destructive" className="repo-picker-error"><AlertDescription>{error}</AlertDescription></Alert>}
              {groups.map(([group, repos]) => (
                <section key={group} className="repo-picker-group" aria-label={group}>
                  <h3>{group}</h3>
                  {repos.map(repo => {
                    const key = repo.name.toLowerCase()
                    const checked = draft.has(key)
                    const available = observed.current.has(key)
                    return (
                      <Label key={key} className="repo-picker-row" data-checked={checked}>
                        <Checkbox checked={checked} disabled={submitting || (!checked && (!repo.issues || !available))}
                          onCheckedChange={value => toggle(repo, value === true)} aria-label={repo.name} />
                        <span className="repo-picker-repository">
                          <span className="repo-picker-name" title={repo.name}>{repo.name}</span>
                          <span className="repo-picker-meta">
                            {roles[repo.role]} · {repo.private ? '私有' : '公开'}{repo.archived ? ' · 归档（只读）' : ''}{!repo.issues ? ' · Issues 已关闭' : ''}
                            {!available && status === 'done' ? ' · 当前账号不可访问' : ''}
                          </span>
                        </span>
                      </Label>
                    )
                  })}
                </section>
              ))}
              {!groups.length && (status === 'loading' && !filtered
                ? <div className="space-y-2 p-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
                : <Empty className="p-4"><EmptyHeader><EmptyMedia variant="icon"><FolderGit2 /></EmptyMedia>
                  <EmptyTitle>{status === 'loading' ? '已加载的仓库中暂无匹配' : '没有匹配的仓库'}</EmptyTitle>
                  <EmptyDescription>{filtered ? '换个关键词，或查看全部所有者。' : '刷新列表后再试。'}</EmptyDescription></EmptyHeader></Empty>)}
            </div>
          </section>
          <section className="repo-picker-selected" aria-labelledby="repo-picker-selected-title">
            <h3 id="repo-picker-selected-title">已选仓库 <Badge variant="secondary">{draft.size}</Badge></h3>
            <div className="repo-picker-selected-list workbench-scroll">
              {!chosen.length && <p className="repo-picker-selected-empty">勾选的仓库会显示在这里。第一个选中的仓库自动设为默认。</p>}
              {chosen.length > 0 && <ul>
                {chosen.map(([key, repo]) => {
                  const isDefault = defaultKey === key
                  const unavailable = status === 'done' && !observed.current.has(key)
                  return <li key={key} className="repo-picker-chosen" data-default={isDefault}>
                    <span className="repo-picker-name" title={repo.name}>{repo.name}</span>
                    <Button type="button" size="icon-xs" variant="ghost" className="repo-picker-remove" disabled={submitting}
                      aria-label={'移除 ' + repo.name} title="移除" onClick={() => toggle(repo, false)}><X /></Button>
                    <div className="repo-picker-chosen-detail">
                      {isDefault ? <Badge variant="secondary"><Star />默认</Badge>
                        : <Button type="button" size="xs" variant="ghost" disabled={submitting} aria-label={'设为默认仓库 ' + repo.name}
                          onClick={() => setSelection(current => ({ ...current, defaultKey: key }))}><Star />设为默认</Button>}
                      {unavailable && <span className="repo-picker-meta">不可访问</span>}
                    </div>
                  </li>
                })}
              </ul>}
            </div>
          </section>
        </div>
        {saveError && <Alert variant="destructive" className="repo-picker-error"><AlertDescription>{saveError}</AlertDescription></Alert>}
        <DialogFooter className="repo-picker-footer">
          <div className="repo-picker-summary" role="status">
            <strong>已选 {draft.size} 个仓库</strong>
            {defaultName && <span title={defaultName}>默认 · {defaultName}</span>}
          </div>
          <div className="repo-picker-actions">
            <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={submitting}>{submitting && <LoaderCircle className="animate-spin" />}保存选择</Button>
          </div>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

export function CreateIssue({ client, account, repositories, defaultRepository, busy, report, onCreated, startWrite, finishWrite }: Omit<DialogProps, 'preferredOwners'> & {
  onCreated: (repo: string, issue: FullIssue) => void; startWrite: () => boolean; finishWrite: () => void
}) {
  const eligible = repositories.filter(repo => repo.issues && !repo.archived).sort((a, b) => a.name.localeCompare(b.name))
  const [open, setOpen] = useState(false)
  const [repo, setRepo] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const titleEntry = useRef<HTMLInputElement>(null)

  function toggle(value: boolean) {
    if (saving) return
    if (value) {
      setRepo(getDefaultRepository(eligible, defaultRepository))
      setTitle('')
      setBody('')
      setError('')
    }
    setOpen(value)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!repo || !title.trim() || !startWrite()) return
    setSaving(true)
    setError('')
    try {
      const saved = await client.request('create', { repo, accountId: account.id, title: title.trim(), body })
      setOpen(false)
      onCreated(repo, saved)
    } catch (cause) {
      if (!report(cause)) setError(errorMessage(cause))
    } finally {
      setSaving(false)
      finishWrite()
    }
  }

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild><Button type="button" disabled={busy || !eligible.length}><Plus />新建 Issue</Button></DialogTrigger>
      <DialogContent showCloseButton={!saving} onOpenAutoFocus={event => { event.preventDefault(); titleEntry.current?.focus() }}>
        <DialogHeader><DialogTitle>新建 Issue</DialogTitle><DialogDescription>Issue 会直接创建到所选 GitHub 仓库。</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="grid gap-2">
            <Label htmlFor="new-repo">目标仓库</Label>
            <Select value={repo} onValueChange={setRepo} disabled={saving}>
              <SelectTrigger id="new-repo" className="w-full min-w-0"><SelectValue placeholder="选择仓库" /></SelectTrigger>
              <SelectContent>{eligible.map(item => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-2"><Label htmlFor="new-title">标题</Label>
            <Input id="new-title" ref={titleEntry} maxLength={256} required value={title} disabled={saving} onChange={event => setTitle(event.target.value)} />
          </div>
          <div className="grid gap-2"><Label htmlFor="new-body">正文<span className="text-muted-foreground">（可选）</span></Label>
            <Textarea id="new-body" rows={5} maxLength={50000} value={body} disabled={saving} onChange={event => setBody(event.target.value)} />
          </div>
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => toggle(false)}>取消</Button>
            <Button type="submit" disabled={saving || !title.trim() || !repo}>{saving && <LoaderCircle className="animate-spin" />}创建 Issue</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
