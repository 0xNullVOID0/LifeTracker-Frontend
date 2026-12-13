import {useSyncExternalStore} from 'react'
import type {DateSeparator} from './dates.ts'

const key = 'lifetracker.dateSeparator'
const listeners = new Set<() => void>()

function getDateSeparator(): DateSeparator {
  return localStorage.getItem(key) === '/' ? '/' : '-'
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function setDateSeparator(separator: DateSeparator) {
  localStorage.setItem(key, separator)
  listeners.forEach((listener) => listener())
}

export function useDateSeparator() {
  return useSyncExternalStore(subscribe, getDateSeparator)
}
