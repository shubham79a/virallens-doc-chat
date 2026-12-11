export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface AuthUser {
  id: string;
  email: string;
  createdAt: string;
}

export interface AuthResponse {
  user: AuthUser;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'connected' | 'disconnected';
}

export type DocumentStatus = 'PROCESSING' | 'READY' | 'FAILED';

export interface DocumentVersionInfo {
  id: string;
  versionNumber: number;
  isActive: boolean;
  status: DocumentStatus;
  errorMessage: string | null;
  summary: string | null;
  starterQuestions: string[];
  createdAt: string;
}

export interface DocumentItem {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  activeVersion: DocumentVersionInfo | null;
  latestVersion: DocumentVersionInfo | null;
}

export interface Citation {
  index: number;
  documentId: string;
  documentTitle: string;
  versionNumber: number;
  pageNumber: number;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[] | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly details?: Record<string, string[] | undefined>;

  constructor(
    message: string,
    status: number,
    details?: Record<string, string[] | undefined>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData =
    typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    details?: Record<string, string[] | undefined>;
  };

  if (!response.ok) {
    throw new ApiError(
      data.error ?? `Request failed with status ${response.status}`,
      response.status,
      data.details
    );
  }

  return data as T;
}

export interface StreamChatCallbacks {
  onMeta?: (data: { conversationId: string }) => void;
  onToken?: (data: { text: string }) => void;
  onCitations?: (data: { citations: Citation[] }) => void;
  onDone?: (data: { messageId: string }) => void;
  onError?: (data: { message: string }) => void;
}

export async function streamChat(
  params: {
    message: string;
    conversationId?: string;
    documentIds?: string[];
  },
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(`${API_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    credentials: 'include',
    cache: 'no-store',
    signal,
  });

  if (!response.ok || !response.body) {
    const errBody = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new ApiError(
      errBody.error ?? `Chat request failed with status ${response.status}`,
      response.status
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawJson = dataLines.join('\n');
    const payload = JSON.parse(rawJson) as Record<string, unknown>;

    switch (eventName) {
      case 'meta':
        callbacks.onMeta?.(payload as { conversationId: string });
        break;
      case 'token':
        callbacks.onToken?.(payload as { text: string });
        break;
      case 'citations':
        callbacks.onCitations?.(payload as { citations: Citation[] });
        break;
      case 'done':
        callbacks.onDone?.(payload as { messageId: string });
        break;
      case 'error':
        callbacks.onError?.(payload as { message: string });
        break;
      default:
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      if (part.trim().length > 0) {
        dispatchBlock(part);
      }
    }
  }

  if (buffer.trim().length > 0) {
    dispatchBlock(buffer);
  }
}

export const api = {
  health: () => request<HealthResponse>('/api/health'),
  signup: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),
  me: () => request<AuthResponse>('/api/auth/me'),

  listDocuments: () =>
    request<{ documents: DocumentItem[] }>('/api/documents'),
  uploadDocument: (file: File, title?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (title) form.append('title', title);
    return request<{ document: DocumentItem }>('/api/documents', {
      method: 'POST',
      body: form,
    });
  },
  uploadDocumentVersion: (documentId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ version: DocumentVersionInfo }>(
      `/api/documents/${documentId}/versions`,
      {
        method: 'POST',
        body: form,
      }
    );
  },
  deleteDocument: (documentId: string) =>
    request<{ ok: boolean; id: string }>(`/api/documents/${documentId}`, {
      method: 'DELETE',
    }),

  listConversations: () =>
    request<{ conversations: ConversationSummary[] }>('/api/conversations'),
  getConversation: (conversationId: string) =>
    request<{ conversation: ConversationDetail }>(
      `/api/conversations/${conversationId}`
    ),
  deleteConversation: (conversationId: string) =>
    request<{ ok: boolean; id: string }>(
      `/api/conversations/${conversationId}`,
      {
        method: 'DELETE',
      }
    ),
};
