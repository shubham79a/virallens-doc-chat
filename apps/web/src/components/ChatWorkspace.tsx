'use client';

import { FormEvent, Fragment, useEffect, useRef, useState } from 'react';
import {
  ChatMessage,
  Citation,
  ConversationSummary,
} from '@/lib/api';

interface ChatWorkspaceProps {
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  messages: ChatMessage[];
  streaming: boolean;
  chatError: string | null;
  selectedDocIds: string[];
  hasReadyDocuments: boolean;
  onNewChat: () => void;
  onSelectConversation: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onSendMessage: (message: string) => void;
  onSelectCitation: (citation: Citation) => void;
}

function renderContentWithCitations(
  content: string,
  citations: Citation[] | null | undefined,
  onSelectCitation: (citation: Citation) => void
) {
  if (!citations || citations.length === 0) {
    return <span className="whitespace-pre-wrap">{content}</span>;
  }

  const citationMap = new Map<number, Citation>();
  for (const c of citations) {
    citationMap.set(c.index, c);
  }

  const parts = content.split(/(\[\d+\])/g);
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((part, idx) => {
        const match = /^\[(\d+)\]$/.exec(part);
        if (match) {
          const num = Number.parseInt(match[1], 10);
          const citation = citationMap.get(num);
          if (citation) {
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectCitation(citation)}
                title={`${citation.documentTitle} (v${citation.versionNumber}, p.${citation.pageNumber})`}
                className="mx-0.5 inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/30"
              >
                [{num}]
              </button>
            );
          }
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </span>
  );
}

export function ChatWorkspace({
  conversations,
  activeConversationId,
  messages,
  streaming,
  chatError,
  selectedDocIds,
  hasReadyDocuments,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onSendMessage,
  onSelectCitation,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput('');
    onSendMessage(trimmed);
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-zinc-950">
      {/* Compact conversation bar */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-zinc-800 bg-zinc-900/40 px-4 py-2.5">
        <button
          type="button"
          onClick={onNewChat}
          className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
        >
          + New Chat
        </button>

        <div className="flex flex-1 items-center gap-1.5 overflow-x-auto">
          {conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`group flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${
                  isActive
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className="max-w-[160px] truncate text-left"
                  title={conv.title}
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteConversation(conv.id);
                  }}
                  aria-label={`Delete conversation ${conv.title}`}
                  className="ml-1 text-zinc-500 opacity-70 hover:text-red-400 group-hover:opacity-100"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
              Grounded RAG Chat
            </p>
            <h2 className="mt-2 text-xl font-semibold text-zinc-100">
              Ask questions about your PDFs
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              {hasReadyDocuments
                ? 'Answers are strictly grounded in your uploaded documents with clickable page-level citations.'
                : 'Upload a PDF in the left sidebar and wait for it to reach READY status to start asking questions.'}
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-emerald-600/20 text-zinc-100 border border-emerald-500/30'
                        : 'bg-zinc-900/90 text-zinc-200 border border-zinc-800'
                    }`}
                  >
                    {isUser ? (
                      <span className="whitespace-pre-wrap">{msg.content}</span>
                    ) : (
                      <>
                        {msg.content ? (
                          renderContentWithCitations(
                            msg.content,
                            msg.citations,
                            onSelectCitation
                          )
                        ) : (
                          <span className="text-zinc-500">Thinking...</span>
                        )}

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-zinc-800 pt-2.5">
                            {msg.citations.map((citation) => (
                              <button
                                key={citation.index}
                                type="button"
                                onClick={() => onSelectCitation(citation)}
                                className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
                              >
                                [{citation.index}] {citation.documentTitle} · p.
                                {citation.pageNumber}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Input form */}
      <div className="border-t border-zinc-800 bg-zinc-900/30 p-4">
        <div className="mx-auto max-w-3xl">
          {chatError && (
            <div
              role="alert"
              className="mb-2.5 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-300"
            >
              {chatError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder={
                selectedDocIds.length > 0
                  ? `Ask about ${selectedDocIds.length} selected document(s)...`
                  : 'Ask a question across your ready documents...'
              }
              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {streaming ? 'Streaming...' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
