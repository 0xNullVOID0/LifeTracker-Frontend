import {apiFetch} from './client.ts'
import type {AssistantAskRequest, AssistantAskResponse} from '../types/assistant.ts'

export function askAssistant(request: AssistantAskRequest, signal?: AbortSignal,): Promise<AssistantAskResponse | null> {
  return apiFetch<AssistantAskResponse>('/api/assistant/ask', {
    method: 'POST',
    body: JSON.stringify(request),
    signal,
  })
}
