'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatWorkspace } from '@/components/ChatWorkspace';
import { CitationDrawer } from '@/components/CitationDrawer';
import { DocumentSidebar } from '@/components/DocumentSidebar';
import {
  ApiError,
  AuthUser,
  ChatMessage,
  Citation,
  ConversationSummary,
  DocumentItem,
  api,
  streamChat,
} from '@/lib/api';

export default function ChatPage() {
  const router = useRouter();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadDocuments = useCallback(async () => {
    try {
      const res = await api.listDocuments();
      setDocuments(res.documents);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  const loadConversations = useCallback(async () => {
    const res = await api.listConversations();
    setConversations(res.conversations);
  }, []);

  // Auth gate on mount
  useEffect(() => {
    let active = true;
    api
      .me()
      .then(async (res) => {
        if (!active) return;
        setUser(res.user);
        setAuthChecking(false);
        await Promise.all([loadDocuments(), loadConversations()]);
      })
      .catch(() => {
        if (!active) return;
        router.replace('/login');
      });

    return () => {
      active = false;
    };
  }, [router, loadDocuments, loadConversations]);

  // Poll documents every 2.5s while any document is PROCESSING
  const hasProcessing = useMemo(
    () =>
      documents.some(
        (doc) =>
          doc.activeVersion?.status === 'PROCESSING' ||
          doc.latestVersion?.status === 'PROCESSING'
      ),
    [documents]
  );

  useEffect(() => {
    if (!user || !hasProcessing) return;
    const timer = setInterval(() => {
      void loadDocuments();
    }, 2500);
    return () => clearInterval(timer);
  }, [user, hasProcessing, loadDocuments]);

  const hasReadyDocuments = useMemo(
    () => documents.some((d) => d.activeVersion?.status === 'READY'),
    [documents]
  );

  async function handleLogout() {
    await api.logout();
    router.replace('/');
  }

  function handleToggleDocScope(docId: string) {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  }

  function handleDocumentDeleted(docId: string) {
    setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
    setActiveCitation((prev) => (prev?.documentId === docId ? null : prev));
    setMessages((prev) =>
      prev.map((m) =>
        m.citations
          ? {
              ...m,
              citations: m.citations.filter((c) => c.documentId !== docId),
            }
          : m
      )
    );
  }

  function handleNewChat() {
    abortControllerRef.current?.abort();
    setActiveConversationId(null);
    setMessages([]);
    setChatError(null);
    setActiveCitation(null);
  }

  async function handleSelectConversation(conversationId: string) {
    abortControllerRef.current?.abort();
    setChatError(null);
    setActiveCitation(null);
    try {
      const res = await api.getConversation(conversationId);
      setActiveConversationId(res.conversation.id);
      setMessages(res.conversation.messages);
    } catch (err) {
      setChatError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load conversation.'
      );
    }
  }

  async function handleDeleteConversation(conversationId: string) {
    try {
      await api.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversationId === conversationId) {
        handleNewChat();
      }
    } catch (err) {
      setChatError(
        err instanceof ApiError
          ? err.message
          : 'Failed to delete conversation.'
      );
    }
  }

  async function handleSendMessage(text: string) {
    if (streaming) return;
    setChatError(null);

    const userMsgId = `temp-user-${Date.now()}`;
    const assistantMsgId = `temp-assistant-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: 'user',
        content: text,
        createdAt: new Date().toISOString(),
      },
      {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        citations: [],
        createdAt: new Date().toISOString(),
      },
    ]);

    setStreaming(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await streamChat(
        {
          message: text,
          conversationId: activeConversationId ?? undefined,
          documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        },
        {
          onMeta: ({ conversationId }) => {
            setActiveConversationId(conversationId);
          },
          onToken: ({ text: token }) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + token }
                  : m
              )
            );
          },
          onCitations: ({ citations }) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, citations } : m
              )
            );
          },
          onDone: ({ messageId }) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, id: messageId } : m
              )
            );
            void loadConversations();
          },
          onError: ({ message }) => {
            setChatError(message);
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setChatError(
          err instanceof ApiError
            ? err.message
            : 'Streaming failed. Please try again.'
        );
      }
    } finally {
      setStreaming(false);
      abortControllerRef.current = null;
    }
  }

  if (authChecking || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Loading workspace...
      </main>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 transition hover:opacity-80"
        >
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            ViralLens
          </span>
          <span className="hidden text-xs text-zinc-500 sm:inline">
            · Document Chat
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-zinc-400 sm:inline">
            {user.email}
          </span>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <DocumentSidebar
          documents={documents}
          loading={docsLoading}
          selectedDocIds={selectedDocIds}
          onToggleDocScope={handleToggleDocScope}
          onClearDocScope={() => setSelectedDocIds([])}
          onDocumentsChanged={loadDocuments}
          onDocumentDeleted={handleDocumentDeleted}
          onSelectStarterQuestion={(q) => void handleSendMessage(q)}
        />

        <ChatWorkspace
          conversations={conversations}
          activeConversationId={activeConversationId}
          messages={messages}
          streaming={streaming}
          chatError={chatError}
          selectedDocIds={selectedDocIds}
          hasReadyDocuments={hasReadyDocuments}
          onNewChat={handleNewChat}
          onSelectConversation={(id) => void handleSelectConversation(id)}
          onDeleteConversation={(id) => void handleDeleteConversation(id)}
          onSendMessage={(msg) => void handleSendMessage(msg)}
          onSelectCitation={(citation) => setActiveCitation(citation)}
        />

        <CitationDrawer
          citation={activeCitation}
          onClose={() => setActiveCitation(null)}
        />
      </div>
    </div>
  );
}
