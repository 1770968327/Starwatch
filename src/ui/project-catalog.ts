import type { ProjectBook } from '../shared/projects'

// There is one desktop window and one local project library. Retain just its
// last snapshot, not a copy for every visit in the navigation history. All
// refreshes, search results and bookmark writes publish here even if their
// originating page was closed while the native request was running.
export function projectCatalog() {
  const empty: ProjectBook = { projects: [], saved: [], asOf: '', updated: 0 }
  let current = empty
  let pending: Promise<ProjectBook> | undefined
  const listeners = new Set<() => void>()
  function publish(next: ProjectBook) {
    current = next
    for (const notify of listeners) notify()
  }
  return {
    get: () => current,
    subscribe(notify: () => void) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    load(read: () => Promise<ProjectBook>) {
      if (current !== empty) return Promise.resolve(current)
      return (pending ??= read()
        .then((next) => {
          if (current === empty) publish(next)
          return current
        })
        .finally(() => {
          pending = undefined
        }))
    },
    refresh: publish,
    merge(next: ProjectBook) {
      // Query metadata and search warnings belong only to the requesting view.
      publish({ ...next, notice: current.notice, search: undefined })
    },
    bookmarks(saved: ProjectBook['saved']) {
      publish({ ...current, saved })
    }
  }
}
