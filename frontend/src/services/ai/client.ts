import {validateAiItineraryDraft, type AiItineraryDraft} from '../../../../shared/aiResponseValidation';
import {apiUrl} from '../api/apiBaseUrl';

export interface AiRequestResult<T> {ok: boolean; provider: 'groq' | 'offline'; data?: T; text?: string; error?: string;}

async function request<T>(prompt: string, mode: 'assistant' | 'itinerary'): Promise<AiRequestResult<T>> {
  try {
    const response = await fetch(apiUrl('/api/ai/chat'), {signal: AbortSignal.timeout(18000), method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prompt: prompt.slice(0, 1800), mode})});
    const payload = await response.json() as {structured?: T; text?: string; error?: string};
    if (!response.ok) return {ok: false, provider: 'offline', error: payload.error || 'Groq is unavailable.'};
    const data = mode === 'itinerary' ? validateAiItineraryDraft(payload.structured) : undefined;
    if (mode === 'itinerary' ? !data : typeof payload.text !== 'string' || !payload.text.trim()) {
      return {ok: false, provider: 'offline', error: 'Invalid AI response. Your itinerary is unchanged.'};
    }
    return {ok: true, provider: 'groq', data: data as T, text: payload.text};
  } catch { return {ok: false, provider: 'offline', error: 'AI service is unavailable; deterministic fallback remains active.'}; }
}

export function requestAiItineraryDraft(prompt: string): Promise<AiRequestResult<AiItineraryDraft>> {
  return request<AiItineraryDraft>(prompt, 'itinerary');
}

export function requestAiRecommendationContext(prompt: string): Promise<AiRequestResult<unknown>> {
  return request(prompt, 'assistant');
}
