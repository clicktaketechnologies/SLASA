// ============================================================
// SLASA Assistant — public AI admissions & support chat client.
// Talks to the academy API (POST /api/chat) on Render. No sign-in
// required; answers are grounded in the academy's CMS content and
// the admin's custom trained notes (see functions/api.mjs).
// ============================================================
import { API_BASE } from '../lib/api';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatReply {
  reply: string;
  mode: 'ai' | 'kb';
  provider?: string | null;
  suggestLead?: boolean;
  syncedAt?: string | null;
}

/** Ask the assistant one question (whole trimmed history is sent). */
export async function askAssistant(messages: ChatTurn[], timeoutMs = 35000): Promise<ChatReply> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages.slice(-12) }),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.message) || `Assistant request failed (${res.status})`);
    return data as ChatReply;
  } finally {
    clearTimeout(timer);
  }
}
