import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  X,
  Send,
  RotateCcw,
  GraduationCap,
  UserPlus,
  Loader2,
  BadgeCheck,
  Sparkles,
} from 'lucide-react';
import { askAssistant, ChatTurn } from '../services/assistantApi';
import { api } from '../lib/api';

// ============================================================
// SLASA Assistant — floating AI admissions & student support
// chatbot for the public website (v3.7).
//
// - Grounded answers: POST /api/chat on the academy API. The
//   backend answers from the CMS content + admin custom notes
//   and never invents facts.
// - Lead capture: when the assistant can't confirm something
//   (or the visitor wants a callback) a small form collects
//   name / contact info and posts it to the existing public
//   "leads" collection so the admissions team sees it in the
//   Leads module.
// - The transcript lives in localStorage only — nothing is
//   stored in the visitor's browser beyond this chat.
// ============================================================

const LS_KEY = 'slasa:v3.7:assistant_chat';

const GREETING =
  "Assalamu alaikum and welcome to SLASA Academy! I'm the admissions advisor here. Ask me anything about our courses, fees, timings, enrolment or location and I'll answer straight away — or pick one of the questions below to get started.";

const QUICK_PROMPTS = [
  'What courses do you offer?',
  'How much are the fees?',
  'How do I enrol my child?',
  'Where are you located?',
  'Do you offer online lessons?',
];

interface LeadForm {
  name: string;
  email: string;
  phone: string;
  course: string;
  message: string;
}

const EMPTY_LEAD: LeadForm = { name: '', email: '', phone: '', course: '', message: '' };

function loadStoredMessages(): ChatTurn[] {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m: unknown) => m && typeof m === 'object' && (m as ChatTurn).role && typeof (m as ChatTurn).content === 'string')
      .slice(-30)
      .map((m: ChatTurn) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
  } catch {
    return [];
  }
}

const MarkdownMessage: React.FC<{ text: string }> = ({ text }) => (
  <div className="space-y-2 text-[13.5px] leading-relaxed [&_a]:text-primary [&_a]:underline [&_li]:ml-4 [&_li]:list-disc [&_ol_li]:list-decimal [&_p]:m-0 [&_strong]:font-bold">
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
  </div>
);

const AssistantWidget: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>(() => {
    const stored = loadStoredMessages();
    return stored.length ? stored : [{ role: 'assistant', content: GREETING }];
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'ai' | 'kb' | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [suggestLead, setSuggestLead] = useState(false);
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [lead, setLead] = useState<LeadForm>(EMPTY_LEAD);
  const [leadSending, setLeadSending] = useState(false);
  const [leadSent, setLeadSent] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const persist = useCallback((msgs: ChatTurn[]) => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(msgs.slice(-30)));
    } catch {
      /* storage full / private mode — chat still works in memory */
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    });
  }, []);

  useEffect(() => {
    if (open) {
      scrollToBottom();
      const t = setTimeout(() => inputRef.current?.focus(), 250);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open, scrollToBottom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Any page element can summon the assistant via
  // window.dispatchEvent(new CustomEvent('slasa:open-assistant')).
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener('slasa:open-assistant', onOpen);
    return () => window.removeEventListener('slasa:open-assistant', onOpen);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || sending) return;
      setError(null);
      setInput('');
      const next: ChatTurn[] = [...messages, { role: 'user' as const, content: question }];
      setMessages(next);
      persist(next);
      setSending(true);
      scrollToBottom();
      try {
        const reply = await askAssistant(next.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-12));
        const withReply: ChatTurn[] = [...next, { role: 'assistant', content: reply.reply }];
        setMessages(withReply);
        persist(withReply);
        setMode(reply.mode);
        setProvider(reply.provider || null);
        setSuggestLead(!!reply.suggestLead);
        if (reply.suggestLead) setShowLeadForm(true);
      } catch (e) {
        const fallback =
          'Sorry — I could not reach the academy server just now. Please try again in a moment, or call us on 0115 916 8231 / e-mail info@slasa.co.uk.';
        const withFallback: ChatTurn[] = [...next, { role: 'assistant', content: fallback }];
        setMessages(withFallback);
        persist(withFallback);
        setError(e instanceof Error && e.message ? e.message : 'Request failed');
      } finally {
        setSending(false);
        scrollToBottom();
      }
    },
    [messages, sending, persist, scrollToBottom]
  );

  const resetChat = useCallback(() => {
    const fresh: ChatTurn[] = [{ role: 'assistant', content: GREETING }];
    setMessages(fresh);
    persist(fresh);
    setSuggestLead(false);
    setShowLeadForm(false);
    setLeadSent(false);
    setLead(EMPTY_LEAD);
    setError(null);
  }, [persist]);

  const submitLead = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (leadSending) return;
      if (!lead.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lead.email.trim())) return;
      setLeadSending(true);
      try {
        await api.post('/api/data/leads', {
          data: {
            name: lead.name.trim().slice(0, 150),
            email: lead.email.trim(),
            phone: lead.phone.trim().slice(0, 40),
            course: lead.course.trim().slice(0, 150),
            message: lead.message.trim().slice(0, 1000),
            source: 'ai-assistant',
          },
        });
        setLeadSent(true);
        setShowLeadForm(false);
        setSuggestLead(false);
      } catch {
        setError('Could not save your details — please call us on 0115 916 8231.');
      } finally {
        setLeadSending(false);
      }
    },
    [lead, leadSending]
  );

  const quickChips = messages.filter((m) => m.role === 'user').length === 0;

  return (
    <>
      {/* Floating action button — sits above the WhatsApp button */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed right-6 md:right-8 bottom-40 md:bottom-28 z-[60] group flex items-center justify-center p-4 rounded-full bg-gradient-to-br from-primary to-primary-light text-white shadow-2xl shadow-primary/40 hover:scale-110 transition-transform"
          aria-label="Open the SLASA AI assistant"
          title="Ask SLASA — AI Admissions Assistant"
        >
          <Sparkles size={26} />
          <span className="absolute -top-1 -right-1 flex h-4 w-4">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-yellow opacity-60" />
            <span className="relative inline-flex rounded-full h-4 w-4 bg-accent-yellow border-2 border-white" />
          </span>
          <span className="max-w-0 overflow-hidden group-hover:max-w-[220px] group-hover:ml-2 transition-all duration-300 font-bold whitespace-nowrap text-sm">
            Ask SLASA AI
          </span>
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div
          className="fixed z-[60] left-3 right-3 top-16 bottom-3 md:left-auto md:top-auto md:right-8 md:bottom-[11.5rem] md:w-[380px] md:h-[560px] flex flex-col bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
          role="dialog"
          aria-label="SLASA AI admissions assistant"
        >
          {/* Header */}
          <div className="bg-primary text-white px-4 py-3.5 flex items-center gap-3 shrink-0">
            <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <GraduationCap size={20} className="text-accent-yellow" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-black text-sm leading-tight">SLASA Assistant</p>
              <p className="text-[11px] text-white/70 font-semibold flex items-center gap-1.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-400" />
                Admissions &amp; Student Support
                {mode && (
                  <span className="ml-1 inline-flex items-center gap-1 bg-white/15 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider">
                    <Bot size={9} />
                    {mode === 'ai' ? `AI · ${provider || 'LLM'}` : 'Live academy data'}
                  </span>
                )}
              </p>
            </div>
            <button
              onClick={resetChat}
              className="p-2 rounded-full hover:bg-white/10 transition-colors"
              aria-label="Start a new conversation"
              title="New conversation"
            >
              <RotateCcw size={16} />
            </button>
            <button
              onClick={() => setOpen(false)}
              className="p-2 rounded-full hover:bg-white/10 transition-colors"
              aria-label="Close the assistant"
            >
              <X size={18} />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-slate-50 px-4 py-4 space-y-4">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {m.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center mr-2 mt-1 shrink-0">
                    <GraduationCap size={14} />
                  </div>
                )}
                <div
                  className={`max-w-[82%] px-3.5 py-2.5 text-[13.5px] leading-relaxed shadow-sm ${
                    m.role === 'user'
                      ? 'bg-primary text-white rounded-2xl rounded-tr-md'
                      : 'bg-white text-slate-800 border border-slate-100 rounded-2xl rounded-tl-md'
                  }`}
                >
                  {m.role === 'assistant' ? <MarkdownMessage text={m.content} /> : <span className="whitespace-pre-wrap">{m.content}</span>}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center mr-2 mt-1 shrink-0">
                  <GraduationCap size={14} />
                </div>
                <div className="bg-white border border-slate-100 rounded-2xl rounded-tl-md px-4 py-3 shadow-sm">
                  <div className="flex gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}

            {leadSent && (
              <div className="flex items-start gap-2 bg-green-50 border border-green-100 text-green-800 rounded-2xl px-4 py-3 text-[13px] font-semibold">
                <BadgeCheck size={16} className="mt-0.5 shrink-0" />
                Thank you — your details are with our admissions team. We usually respond within 24–48 hours.
              </div>
            )}

            {/* Lead capture form */}
            {showLeadForm && !leadSent && (
              <form
                onSubmit={submitLead}
                className="bg-white border border-primary/20 rounded-2xl p-4 space-y-2.5 shadow-sm"
                aria-label="Leave your details for a callback"
              >
                <p className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-1.5">
                  <UserPlus size={13} /> Leave your details
                </p>
                <input
                  value={lead.name}
                  onChange={(e) => setLead({ ...lead, name: e.target.value })}
                  placeholder="Your name *"
                  required
                  className="w-full bg-slate-100 rounded-xl px-3 py-2.5 text-[13px] outline-none focus:ring-2 focus:ring-primary/20"
                />
                <input
                  value={lead.email}
                  onChange={(e) => setLead({ ...lead, email: e.target.value })}
                  placeholder="E-mail address *"
                  type="email"
                  required
                  className="w-full bg-slate-100 rounded-xl px-3 py-2.5 text-[13px] outline-none focus:ring-2 focus:ring-primary/20"
                />
                <input
                  value={lead.phone}
                  onChange={(e) => setLead({ ...lead, phone: e.target.value })}
                  placeholder="Phone / WhatsApp (optional)"
                  className="w-full bg-slate-100 rounded-xl px-3 py-2.5 text-[13px] outline-none focus:ring-2 focus:ring-primary/20"
                />
                <input
                  value={lead.course}
                  onChange={(e) => setLead({ ...lead, course: e.target.value })}
                  placeholder="Course of interest (optional)"
                  className="w-full bg-slate-100 rounded-xl px-3 py-2.5 text-[13px] outline-none focus:ring-2 focus:ring-primary/20"
                />
                <textarea
                  value={lead.message}
                  onChange={(e) => setLead({ ...lead, message: e.target.value })}
                  placeholder="Anything you'd like the team to know? (optional)"
                  rows={2}
                  className="w-full bg-slate-100 rounded-xl px-3 py-2.5 text-[13px] outline-none focus:ring-2 focus:ring-primary/20 resize-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={leadSending || !lead.name.trim() || !lead.email.trim()}
                    className="btn-primary flex-1 !py-2.5 !px-4 !rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {leadSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={14} />}
                    Send to admissions
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLeadForm(false)}
                    className="px-3 py-2.5 text-[12px] font-bold text-neutral-400 hover:text-neutral-600"
                  >
                    Close
                  </button>
                </div>
              </form>
            )}

            {/* Quick prompts */}
            {quickChips && !sending && (
              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    className="bg-white border border-slate-200 hover:border-primary/50 hover:text-primary rounded-full px-3 py-1.5 text-[12px] font-semibold text-slate-600 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <p className="text-[11px] text-red-500 font-semibold px-1">
                {error}
              </p>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="shrink-0 border-t border-slate-100 bg-white px-3 py-3"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about courses, fees, admissions…"
                className="flex-1 bg-slate-100 rounded-2xl px-4 py-3 text-[13.5px] outline-none focus:ring-2 focus:ring-primary/20 min-w-0"
                maxLength={1000}
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                className="bg-secondary text-white p-3 rounded-2xl shadow-md shadow-secondary/20 hover:opacity-90 disabled:opacity-40 transition-all shrink-0"
                aria-label="Send message"
              >
                <Send size={16} />
              </button>
            </div>
            <div className="flex items-center justify-between mt-2 px-1">
              <p className="text-[10px] text-neutral-400 font-medium">
                AI answers — for billing or complaints our staff follow up personally.
              </p>
              <button
                type="button"
                onClick={() => setShowLeadForm((v) => !v)}
                className="text-[10px] font-black text-primary/70 hover:text-primary uppercase tracking-wider shrink-0 ml-2"
              >
                Leave details
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default AssistantWidget;
