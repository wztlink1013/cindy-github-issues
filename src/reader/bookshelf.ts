import { useEffect, useState } from 'react'
import { getPreference, listBooks, loadPreferences, type LocalBook } from './library'

export function useBookshelf() {
  const [books, setBooks] = useState<LocalBook[]>([])
  const [recentId, setRecentId] = useState('')
  const [status, setStatus] = useState({ loading: true, libraryError: false, progressError: false })

  useEffect(() => {
    let current = true
    void Promise.allSettled([listBooks(), loadPreferences()]).then(([library, preferences]) => {
      if (!current) return
      if (library.status === 'fulfilled') setBooks(library.value)
      if (preferences.status === 'fulfilled') setRecentId(getPreference('last-book', ''))
      setStatus({ loading: false, libraryError: library.status === 'rejected', progressError: preferences.status === 'rejected' })
    })
    return () => { current = false }
  }, [])

  return { ...status, books, setBooks, recentBook: books.find(book => book.id === recentId), setRecentId }
}

export type Bookshelf = ReturnType<typeof useBookshelf>
