'use client';

import { FormEvent, KeyboardEvent, useMemo, useRef, useState } from 'react';
import { Bot, Send, Sparkles, UserRound, LoaderCircle, RotateCcw } from 'lucide-react';

type Message = { role: 'user' | 'model'; text: string };
type AssistantChatProps = { compact?: boolean };

const suggestions = [
  'Why did my revenue change compared with the previous 30 days?',
  'Which products need replenishment?',
  'How is my gross profit performing?',
  'Where are my expenses concentrated?',
];

export function AssistantChat({ compact = false }: AssistantChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scope, setScope] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSend = useMemo(() => input.trim().length > 0 && !loading, [input, loading]);

  async function sendMessage(value = input) {
    const text = value.trim();
    if (!text || loading) return;
    const nextMessages = [...messages, { role: 'user' as const, text }];
    setMessages(nextMessages);
    setInput('');
    setError('');
    setLoading(true);
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: messages.slice(-8) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to get an answer.');
      setMessages([...nextMessages, { role: 'model', text: result.answer }]);
      setScope(`${result.context?.business || 'Your workspace'} · ${result.context?.branchScope || 'Authorized branches'}`);
    } catch (caught) {
      setMessages(messages);
      setInput(text);
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <section className={`overflow-hidden rounded-2xl border border-[#e2eae3] bg-white shadow-[0_5px_18px_rgba(20,50,30,.035)] ${compact ? '' : 'min-h-[650px]'}`}>
      <div className="flex items-center justify-between gap-3 border-b border-[#edf1ed] px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf7ef] text-[#16804d]"><Sparkles size={19}/></span>
          <div className="min-w-0"><h2 className="text-sm font-extrabold text-[#26372d]">{compact ? 'Ask your business analyst' : 'AI Business Assistant'}</h2><p className="mt-0.5 text-[11px] text-[#87938c]">Powered by Gemini · Uses your authorized workspace data</p></div>
        </div>
        {messages.length > 0 && <button type="button" onClick={() => { setMessages([]); setError(''); setScope(''); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-semibold text-[#718078] hover:bg-[#f5f8f5]" title="Start a new conversation"><RotateCcw size={13}/> New chat</button>}
      </div>

      <div className={`space-y-4 overflow-y-auto px-4 py-5 sm:px-6 ${compact ? 'max-h-[440px] min-h-[230px]' : 'min-h-[430px] max-h-[560px]'}`}>
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-xl flex-col items-center py-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f0f8f1] text-[#16804d]"><Bot size={27}/></span>
            <h3 className="mt-4 text-base font-extrabold text-[#26372d]">What would you like to understand?</h3>
            <p className="mt-2 max-w-md text-xs leading-5 text-[#87938c]">Ask about sales performance, inventory, expenses, products, or branch results. Answers are grounded in the records your account can access.</p>
            <div className="mt-5 grid w-full gap-2 sm:grid-cols-2">
              {suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => void sendMessage(suggestion)} disabled={loading} className="rounded-xl border border-[#e8eee8] bg-[#fbfdfb] p-3 text-left text-[11px] font-medium leading-5 text-[#52635a] transition hover:border-[#b9d8c1] hover:bg-[#f3faf4] disabled:opacity-50">{suggestion}</button>)}
            </div>
          </div>
        ) : messages.map((message, index) => (
          <div key={`${message.role}-${index}`} className={`flex items-start gap-2.5 ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${message.role === 'user' ? 'bg-[#eaf0ec] text-[#52635a]' : 'bg-[#edf7ef] text-[#16804d]'}`}>{message.role === 'user' ? <UserRound size={15}/> : <Bot size={16}/>}</span>
            <div className={`max-w-[88%] rounded-2xl px-4 py-3 ${message.role === 'user' ? 'rounded-tr-md bg-[#eaf5ec] text-[#294334]' : 'rounded-tl-md bg-[#f7faf7] text-[#405247]'}`}>
              <p className="whitespace-pre-wrap break-words text-xs leading-6">{message.text}</p>
            </div>
          </div>
        ))}
        {loading && <div className="flex items-center gap-2 pl-10 text-xs text-[#87938c]"><LoaderCircle size={15} className="animate-spin text-[#16804d]"/> Reviewing your workspace data…</div>}
        {error && <div role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-700">{error}</div>}
        {scope && <p className="pl-10 text-[10px] text-[#9aa59e]">Data scope: {scope}</p>}
      </div>

      <form onSubmit={onSubmit} className="border-t border-[#edf1ed] bg-[#fcfdfc] p-3 sm:p-4">
        <div className="flex items-end gap-2 rounded-xl border border-[#dfe8e1] bg-white p-2 shadow-sm transition focus-within:border-[#8fbea0] focus-within:ring-2 focus-within:ring-[#16804d]/10">
          <textarea ref={textareaRef} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={onKeyDown} rows={1} maxLength={1200} placeholder="Ask a question about your business…" className="max-h-32 min-h-10 flex-1 resize-y bg-transparent px-2 py-2 text-xs leading-5 text-[#26372d] outline-none placeholder:text-[#a0aaa3]" aria-label="Your question" />
          <button type="submit" disabled={!canSend} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#16804d] text-white transition hover:bg-[#0f693e] disabled:cursor-not-allowed disabled:bg-[#b7c8bc]" aria-label="Send message"><Send size={16}/></button>
        </div>
        <div className="mt-2 flex items-center justify-between px-1"><p className="text-[10px] text-[#9aa59e]">Enter to send · Shift + Enter for a new line</p><p className="text-[10px] tabular-nums text-[#a0aaa3]">{input.length}/1,200</p></div>
      </form>
    </section>
  );
}
