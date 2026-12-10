import { useEffect, useState } from 'react'
import { isBrowserPreview } from '@/github'

export function useWorkspaceLocale() {
  const [english, setEnglish] = useState(!isBrowserPreview)
  useEffect(() => {
    let current = true
    void fetch('/app-context').then(async response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return
      const { context } = await response.json()
      if (current) setEnglish((context?.uiLocale ?? context?.locale) !== 'zh-CN')
    }).catch(() => {})
    return () => { current = false }
  }, [])
  useEffect(() => { document.documentElement.lang = english ? 'en' : 'zh-CN' }, [english])
  return english
}
