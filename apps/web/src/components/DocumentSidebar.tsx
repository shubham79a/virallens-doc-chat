'use client';

import { DragEvent, useRef, useState } from 'react';
import { ApiError, DocumentItem, api } from '@/lib/api';

interface DocumentSidebarProps {
  documents: DocumentItem[];
  loading: boolean;
  selectedDocIds: string[];
  onToggleDocScope: (docId: string) => void;
  onClearDocScope: () => void;
  onDocumentsChanged: () => Promise<void>;
  onDocumentDeleted: (docId: string) => void;
  onSelectStarterQuestion: (question: string) => void;
}

function StatusBadge({ status }: { status: 'PROCESSING' | 'READY' | 'FAILED' }) {
  const styles =
    status === 'READY'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : status === 'PROCESSING'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 animate-pulse'
        : 'border-red-500/30 bg-red-500/10 text-red-300';

  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${styles}`}
    >
      {status}
    </span>
  );
}

export function DocumentSidebar({
  documents,
  loading,
  selectedDocIds,
  onToggleDocScope,
  onClearDocScope,
  onDocumentsChanged,
  onDocumentDeleted,
  onSelectStarterQuestion,
}: DocumentSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const [targetDocForVersion, setTargetDocForVersion] = useState<string | null>(
    null
  );
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSummaries, setExpandedSummaries] = useState<
    Record<string, boolean>
  >({});

  async function handleUploadNewPdf(file: File | undefined) {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF file.');
      return;
    }

    setError(null);
    setUploading(true);
    try {
      await api.uploadDocument(file);
      await onDocumentsChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to upload PDF.'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleUploadVersion(file: File | undefined) {
    const docId = targetDocForVersion;
    setTargetDocForVersion(null);
    if (!file || !docId) return;

    setError(null);
    setUploading(true);
    try {
      await api.uploadDocumentVersion(docId, file);
      await onDocumentsChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to upload new version.'
      );
    } finally {
      setUploading(false);
      if (versionInputRef.current) versionInputRef.current.value = '';
    }
  }

  async function handleDelete(doc: DocumentItem) {
    const confirmed = window.confirm(
      `Delete "${doc.title}" and all its versions permanently?`
    );
    if (!confirmed) return;

    setError(null);
    try {
      await api.deleteDocument(doc.id);
      onDocumentDeleted(doc.id);
      await onDocumentsChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to delete document.'
      );
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleUploadNewPdf(file);
  }

  function toggleSummary(docId: string) {
    setExpandedSummaries((prev) => ({
      ...prev,
      [docId]: !(prev[docId] ?? true),
    }));
  }

  return (
    <aside className="flex h-full w-full flex-col border-b border-zinc-800 bg-zinc-950/80 lg:w-80 lg:shrink-0 lg:border-b-0 lg:border-r">
      <div className="border-b border-zinc-800 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">
            Document Library
          </h2>
          {selectedDocIds.length > 0 && (
            <button
              type="button"
              onClick={onClearDocScope}
              className="text-xs text-emerald-400 hover:text-emerald-300"
            >
              Scope: {selectedDocIds.length} (Clear)
            </button>
          )}
        </div>

        {/* Drag-and-drop / file picker upload */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              fileInputRef.current?.click();
            }
          }}
          className={`mt-3 cursor-pointer rounded-xl border border-dashed p-3.5 text-center transition ${
            isDragging
              ? 'border-emerald-400 bg-emerald-500/10'
              : 'border-zinc-700 bg-zinc-900/50 hover:border-zinc-500'
          }`}
        >
          <p className="text-xs font-medium text-zinc-200">
            {uploading ? 'Uploading PDF...' : 'Drop PDF here or click to upload'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Max 25 MB · Table-aware indexing
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => void handleUploadNewPdf(e.target.files?.[0])}
        />

        <input
          ref={versionInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => void handleUploadVersion(e.target.files?.[0])}
        />

        {error && (
          <p className="mt-2 rounded-lg border border-red-500/30 bg-red-950/40 px-2.5 py-1.5 text-xs text-red-300">
            {error}
          </p>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {loading && documents.length === 0 ? (
          <p className="px-2 py-4 text-xs text-zinc-500">
            Loading documents...
          </p>
        ) : documents.length === 0 ? (
          <p className="px-2 py-4 text-xs text-zinc-500">
            No documents uploaded yet. Upload a PDF to get started.
          </p>
        ) : (
          documents.map((doc) => {
            const displayVersion = doc.latestVersion ?? doc.activeVersion;
            const activeVersion = doc.activeVersion;
            const status = displayVersion?.status ?? 'PROCESSING';
            const versionNumber = displayVersion?.versionNumber ?? 1;
            const isSummaryOpen = expandedSummaries[doc.id] ?? true;
            const isScoped = selectedDocIds.includes(doc.id);
            const canScope = activeVersion?.status === 'READY';

            return (
              <div
                key={doc.id}
                className={`rounded-xl border p-3 transition ${
                  isScoped
                    ? 'border-emerald-500/50 bg-emerald-950/20'
                    : 'border-zinc-800 bg-zinc-900/60'
                }`}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={isScoped}
                    disabled={!canScope}
                    onChange={() => onToggleDocScope(doc.id)}
                    title={
                      canScope
                        ? 'Include in chat scope'
                        : 'Document must be READY to scope'
                    }
                    className="mt-1 h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-950 text-emerald-500 focus:ring-emerald-500 disabled:opacity-40"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3
                        className="truncate text-xs font-semibold text-zinc-100"
                        title={doc.title}
                      >
                        {doc.title}
                      </h3>
                      <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-300">
                        v{versionNumber}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <StatusBadge status={status} />
                      {displayVersion?.status === 'FAILED' &&
                        displayVersion.errorMessage && (
                          <span
                            className="truncate text-[10px] text-red-400"
                            title={displayVersion.errorMessage}
                          >
                            {displayVersion.errorMessage}
                          </span>
                        )}
                    </div>
                  </div>
                </div>

                {activeVersion?.summary && (
                  <div className="mt-2.5 border-t border-zinc-800/80 pt-2">
                    <button
                      type="button"
                      onClick={() => toggleSummary(doc.id)}
                      className="flex w-full items-center justify-between text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                    >
                      <span>Summary</span>
                      <span>{isSummaryOpen ? '−' : '+'}</span>
                    </button>
                    {isSummaryOpen && (
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                        {activeVersion.summary}
                      </p>
                    )}
                  </div>
                )}

                {activeVersion?.starterQuestions &&
                  activeVersion.starterQuestions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {activeVersion.starterQuestions.map((question, qIdx) => (
                        <button
                          key={qIdx}
                          type="button"
                          onClick={() => onSelectStarterQuestion(question)}
                          className="rounded-lg border border-zinc-700/80 bg-zinc-950/70 px-2 py-1 text-left text-[11px] text-zinc-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
                        >
                          {question}
                        </button>
                      ))}
                    </div>
                  )}

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-800/80 pt-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setTargetDocForVersion(doc.id);
                      versionInputRef.current?.click();
                    }}
                    className="text-[11px] font-medium text-zinc-300 hover:text-emerald-400 disabled:opacity-50"
                  >
                    Upload New Version
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(doc)}
                    className="text-[11px] font-medium text-zinc-500 hover:text-red-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
