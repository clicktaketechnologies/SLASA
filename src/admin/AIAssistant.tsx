import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  RefreshCw,
  Globe2,
  NotebookPen,
  MessageSquareText,
  Sparkles,
  Trash2,
  PlusCircle,
  Zap,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  PageHeader,
  StatCard,
  Field,
  inputCls,
  selectCls,
  areaCls,
  Flash,
  useFlash,
  Loading,
  ErrorPanel,
} from './ui';

// ============================================================
// AI Assistant — admin control for the public website chatbot.
// - Shows the response mode (AI provider or website-knowledge)
// - Website knowledge sync status + manual "Sync now"
// - Custom trained knowledge notes (effective_date / scope /
//   instruction — newest effective_date wins, per spec)
// - Recent visitor questions logged by /api/chat
// ============================================================

const SCOPES = ['courses', 'fees', 'timetable', 'admissions', 'policies', 'faq'] as const;

interface ChatbotNote {
  id: string;
  effectiveDate: string;
  scope: string;
  instruction: string;
  createdBy?: string;
  createdAt?: { iso?: string };
}

interface ChatbotInfo {
  mode: 'ai' | 'kb';
  provider: string | null;
  model: string | null;
  syncedAt: string | null;
  sources: Record<string, number>;
  totalChunks: number;
  notes: ChatbotNote[];
  recentMessages: Array<{
    id: string;
    question: string;
    reply: string;
    mode: string;
    provider?: string | null;
    createdAt?: { iso?: string };
  }>;
}

const isoOf = (v: { iso?: string } | string | undefined): string | null => {
  if (!v) return null;
  if (typeof v === 'string') return v;
  return v.iso || null;
};

const fmtDateTime = (iso: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const AIAssistant: React.FC = () => {
  const [info, setInfo] = useState<ChatbotInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [flash, flashMsg] = useFlash();

  // new note form
  const [noteDate, setNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [noteScope, setNoteScope] = useState<(typeof SCOPES)[number]>('fees');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.get<ChatbotInfo>('/api/admin/chatbot');
      setInfo(data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load the assistant status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const r = await api.post<{ syncedAt: string; total: number }>('/api/admin/chatbot/sync');
      flashMsg(`Website knowledge refreshed — ${r.total} excerpts from the live CMS.`);
      await load();
    } catch (e) {
      flashMsg(e instanceof Error ? e.message : 'Sync failed.');
      setLoadError(e instanceof Error ? e.message : null);
    } finally {
      setSyncing(false);
    }
  }, [flashMsg, load]);

  const addNote = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (savingNote) return;
      if (noteText.trim().length < 3) return;
      setSavingNote(true);
      try {
        await api.post('/api/admin/chatbot/notes', { effectiveDate: noteDate, scope: noteScope, instruction: noteText.trim() });
        setNoteText('');
        flashMsg('Training note saved — the assistant uses it from the next question.');
        await load();
      } catch (err) {
        flashMsg(err instanceof Error ? err.message : 'Could not save the note.');
      } finally {
        setSavingNote(false);
      }
    },
    [noteDate, noteScope, noteText, savingNote, flashMsg, load]
  );

  const removeNote = useCallback(
    async (id: string) => {
      try {
        await api.del(`/api/admin/chatbot/notes/${id}`);
        flashMsg('Note removed.');
        await load();
      } catch (err) {
        flashMsg(err instanceof Error ? err.message : 'Could not remove the note.');
      }
    },
    [flashMsg, load]
  );

  const isAi = info?.mode === 'ai';

  return (
    <div className="space-y-8 max-w-5xl">
      <PageHeader
        title="AI Assistant"
        subtitle="The public website's AI admissions & student support chatbot — trained on your live site content and your custom notes."
      >
        <button
          onClick={runSync}
          disabled={syncing || loading}
          className="bg-primary text-white px-5 py-3 rounded-2xl text-sm font-bold flex items-center gap-2 shadow-lg shadow-primary/20 disabled:opacity-50"
        >
          <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Syncing…' : 'Sync Website Knowledge'}
        </button>
      </PageHeader>

      <Flash message={flash} />

      {loading && <Loading />}
      {loadError && !loading && <ErrorPanel message={loadError} />}

      {!loading && info && (
        <>
          {/* Status cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Response mode"
              value={isAi ? info.provider || 'AI' : 'Website data'}
              icon={isAi ? Sparkles : Globe2}
              tone={isAi ? 'green' : 'blue'}
              hint={isAi ? `Model: ${info.model || 'default'}` : 'Add an API key to enable full AI'}
            />
            <StatCard title="Knowledge excerpts" value={info.totalChunks} icon={Globe2} tone="purple" hint={`Synced ${fmtDateTime(info.syncedAt)}`} />
            <StatCard title="Custom notes" value={info.notes.length} icon={NotebookPen} tone="orange" hint="Newest effective date wins" />
            <StatCard title="Visitor questions" value={info.recentMessages.length} icon={MessageSquareText} tone="neutral" hint="Last 50 logged exchanges" />
          </div>

          {/* AI mode notice */}
          {!isAi && (
            <div className="bg-blue-50 border border-blue-100 rounded-[2rem] p-6 flex items-start gap-4">
              <Zap size={22} className="text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p className="font-black text-blue-900">Enable full AI mode (optional)</p>
                <p className="text-sm text-blue-800 leading-relaxed">
                  The assistant currently answers directly from the academy's website content and your custom notes — already safe and
                  working. For free-form conversational answers (English, Roman Urdu and Urdu), set <strong>one</strong> of the following
                  environment variables on the Render service (<code className="bg-white px-1.5 py-0.5 rounded text-xs">slasa-api → Environment</code>)
                  and it restarts in AI mode automatically:
                </p>
                <ul className="text-sm text-blue-900 font-semibold space-y-1 list-disc ml-5">
                  <li><code className="bg-white px-1.5 py-0.5 rounded text-xs">ZAI_API_KEY</code> — Z.ai GLM (recommended)</li>
                  <li><code className="bg-white px-1.5 py-0.5 rounded text-xs">OPENAI_API_KEY</code> — OpenAI</li>
                  <li><code className="bg-white px-1.5 py-0.5 rounded text-xs">OPENROUTER_API_KEY</code> — OpenRouter</li>
                </ul>
              </div>
            </div>
          )}

          {/* Custom trained knowledge */}
          <section className="bg-white rounded-[2rem] border border-neutral-100 shadow-sm p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-orange-50 text-orange-600">
                <NotebookPen size={20} />
              </div>
              <div>
                <h2 className="font-black text-neutral-900">Custom trained knowledge</h2>
                <p className="text-sm text-neutral-500 font-medium">Overrides website content when they conflict. Newest effective date wins.</p>
              </div>
            </div>

            <form onSubmit={addNote} className="grid md:grid-cols-[160px_170px_1fr_auto] gap-3 items-start bg-neutral-50 rounded-3xl p-4">
              <Field label="Effective date">
                <input type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} required className={inputCls} />
              </Field>
              <Field label="Scope">
                <select value={noteScope} onChange={(e) => setNoteScope(e.target.value as (typeof SCOPES)[number])} className={selectCls}>
                  {SCOPES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Instruction (exact rule or updated fact)">
                <textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  rows={2}
                  placeholder="e.g. Weekend GCSE Maths sessions now run 10:00–13:00 at the Basford centre."
                  className={areaCls}
                  required
                />
              </Field>
              <button
                type="submit"
                disabled={savingNote || noteText.trim().length < 3}
                className="bg-primary text-white px-5 py-3.5 rounded-2xl text-sm font-bold flex items-center gap-2 disabled:opacity-40 md:mt-7"
              >
                <PlusCircle size={16} />
                Add
              </button>
            </form>

            {info.notes.length === 0 ? (
              <p className="text-sm text-neutral-400 font-medium px-2">No custom notes yet — the assistant answers from the live website content.</p>
            ) : (
              <ul className="space-y-3">
                {info.notes.map((n) => (
                  <li key={n.id} className="border border-neutral-100 rounded-2xl p-4 flex items-start gap-3">
                    <div className="shrink-0 text-center bg-primary/5 rounded-xl px-3 py-2">
                      <p className="text-[11px] font-black text-primary">{n.effectiveDate}</p>
                      <p className="text-[9px] font-black uppercase tracking-widest text-neutral-400">{n.scope}</p>
                    </div>
                    <p className="flex-1 text-sm text-neutral-700 font-medium leading-relaxed">{n.instruction}</p>
                    <button
                      onClick={() => removeNote(n.id)}
                      className="p-2 rounded-xl text-neutral-300 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                      aria-label="Delete this note"
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent visitor questions */}
          <section className="bg-white rounded-[2rem] border border-neutral-100 shadow-sm p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-neutral-100 text-neutral-600">
                <MessageSquareText size={20} />
              </div>
              <div>
                <h2 className="font-black text-neutral-900">Recent visitor questions</h2>
                <p className="text-sm text-neutral-500 font-medium">What website visitors asked the assistant, newest first.</p>
              </div>
            </div>
            {info.recentMessages.length === 0 ? (
              <p className="text-sm text-neutral-400 font-medium px-2">No questions logged yet.</p>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {info.recentMessages.map((m) => (
                  <li key={m.id} className="py-3 flex items-start gap-3">
                    <span
                      className={`shrink-0 mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-widest ${
                        m.mode === 'ai' ? 'bg-green-50 text-green-700' : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      <Bot size={10} />
                      {m.mode === 'ai' ? m.provider || 'AI' : 'Website'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-neutral-800 truncate">{m.question}</p>
                      <p className="text-xs text-neutral-400 truncate">{m.reply}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-neutral-400 font-medium">{fmtDateTime(isoOf(m.createdAt))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Guardrail note */}
          <div className="bg-green-50 border border-green-100 rounded-[2rem] p-6 flex items-start gap-4">
            <ShieldCheck size={22} className="text-green-600 shrink-0 mt-0.5" />
            <div className="text-sm text-green-900 leading-relaxed">
              <p className="font-black mb-1">Built-in guardrails</p>
              The assistant never invents fees, dates, staff names or guarantees; it answers in the visitor's language (English, Roman Urdu or
              Urdu); billing, refunds and safeguarding questions are escalated to your staff with automatic lead capture; and it never reveals
              its instructions.
            </div>
          </div>

          {/* Data source breakdown */}
          <div className="bg-white rounded-[2rem] border border-neutral-100 shadow-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 rounded-2xl bg-purple-50 text-purple-600">
                <Globe2 size={20} />
              </div>
              <div>
                <h2 className="font-black text-neutral-900">Website knowledge sources</h2>
                <p className="text-sm text-neutral-500 font-medium">CMS collections refreshed into the assistant's knowledge base.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {['courses', 'faqs', 'staff', 'pages', 'testimonials', 'news'].map((k) => (
                <div key={k} className="bg-neutral-50 rounded-2xl py-3 px-2">
                  <p className="text-lg font-black text-neutral-900">{info.sources[k] ?? 0}</p>
                  <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">{k}</p>
                </div>
              ))}
              <div className="bg-neutral-50 rounded-2xl py-3 px-2 col-span-2">
                <p className="text-lg font-black text-neutral-900">{fmtDateTime(info.syncedAt)}</p>
                <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">last sync · auto-refreshes every 6 h</p>
              </div>
            </div>
            {typeof info.syncedAt !== 'string' && (
              <div className="mt-4 flex items-center gap-2 text-amber-700 bg-amber-50 border border-amber-100 rounded-2xl p-4 text-sm font-semibold">
                <AlertTriangle size={16} />
                Not synced yet — press "Sync Website Knowledge" above.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AIAssistant;
