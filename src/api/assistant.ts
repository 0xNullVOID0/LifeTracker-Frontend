import {apiFetch} from './client.ts'
import type {AssistantAskRequest, AssistantAskResponse} from '../types/assistant.ts'

export function getAssistantOldestDate(signal: AbortSignal) {
  return apiFetch<{oldestDate: string | null; maxWindowDays: number}>('/api/assistant/oldest-date', {signal})
}

export function askAssistant(request: AssistantAskRequest, signal?: AbortSignal): Promise<AssistantAskResponse | null> {
  return apiFetch<AssistantAskResponse>('/api/assistant/ask', {
    method: 'POST',
    body: JSON.stringify(request),
    signal,
  })
}
