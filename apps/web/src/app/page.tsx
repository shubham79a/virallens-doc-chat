'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const CAPABILITIES = [
  {
    badge: '01 · Ingestion',
    title: 'Table-Aware PDF Ingestion',
    description:
      'Preserves GitHub-flavored Markdown tables row-by-row and automatically repeats header and separator rows whenever large tables span multiple chunks.',
  },
  {
    badge: '02 · Search',
    title: 'Hybrid Semantic + Lexical Retrieval',
    description:
      'Combines pgvector cosine similarity with PostgreSQL full-text tsvector ranking in a single parameterized query so both concepts and exact figures surface.',
  },
  {
    badge: '03 · Grounding',
    title: 'Verifiable Inline Citations & Source Drawer',
    description:
      'Every claim maps to a clickable [1], [2] badge revealing the exact document title, active version pill, page number, and verbatim chunk excerpt.',
  },
  {
    badge: '04 · Orientation',
    title: 'Instant Document Orientation',
    description:
      'Every upload automatically generates a concise 2–3 sentence executive summary and 3 clickable starter questions to jump straight into analysis.',
  },
];

const SECURITY_PILLARS = [
  {
    title: 'SQL-Level Tenant Isolation',
    code: 'WHERE user_id = $currentUserId',
    description:
      'Every document query, vector similarity search, and full-text lookup filters by user_id directly inside PostgreSQL—never post-filtered in application memory.',
  },
  {
    title: 'Atomic Versioning & Hard Deletes',
    code: 'v1 -> v2 · ON DELETE CASCADE',
    description:
      'Uploading a new version swaps active chunks inside a single database transaction and purges superseded files. Deleting a document wipes storage and all Postgres rows immediately.',
  },
  {
    title: 'Anti-Hallucination & Injection Defense',
    code: '<untrusted_document_context>',
    description:
      'Retrieved chunks are isolated in XML delimiters treated strictly as passive data. If similarity falls below threshold or context is missing, the assistant abstains cleanly.',
  },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Upload & Table-Index',
    description:
      'Drop any PDF up to 25 MB. Pages are transcribed with explicit page markers, chunked without breaking tables, and embedded into 1536-dim pgvector + tsvector.',
  },
  {
    step: '02',
    title: 'Hybrid Retrieval & Grounding',
    description:
      'Your question is embedded and scored against active, tenant-scoped chunks. Top matches are wrapped in untrusted XML context and streamed via SSE.',
  },
  {
    step: '03',
    title: 'Inspect & Verify Sources',
    description:
      'Click any inline citation pill to open the Source Inspector drawer and verify the exact document version, page number, and verbatim table or prose excerpt.',
  },
];

const STACK_PILLS = [
  'Next.js',
  'Express',
  'PostgreSQL + pgvector',
  'Gemini 3.5 Flash-Lite',
];

export default function LandingPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText('shubh79.nolan@gmail.com');
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  useEffect(() => {
    let active = true;
    api
      .me()
      .then(() => {
        if (active) setIsAuthenticated(true);
      })
      .catch(() => {
        if (active) setIsAuthenticated(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="text-sm font-semibold tracking-tight text-zinc-100">
              ViralLens
            </span>
            <span className="hidden text-xs text-zinc-500 sm:inline">
              · Document Chat
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-medium text-zinc-400 md:flex">
            <a
              href="#capabilities"
              className="transition hover:text-zinc-100"
            >
              Capabilities
            </a>
            <a href="#security" className="transition hover:text-zinc-100">
              Security
            </a>
            <a
              href="#how-it-works"
              className="transition hover:text-zinc-100"
            >
              How It Works
            </a>
            <a href="#contact" className="transition hover:text-zinc-100">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <Link
                href="/chat"
                className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                Open Workspace →
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-900"
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Section 1 — Hero (Full-Viewport) */}
        <section className="relative overflow-hidden border-b border-zinc-800/80">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.12),_transparent_60%)]" />
          <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col justify-center gap-12 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:py-20">
            <div className="max-w-2xl flex-1">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Tenant-Isolated RAG · Page-Level Citations
              </div>

              <h1 className="mt-5 text-4xl font-semibold tracking-tight text-zinc-50 sm:text-5xl lg:leading-[1.1]">
                Chat with your private documents—grounded, cited, and isolated.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400">
                Upload complex PDFs with dense financial or technical tables.
                ViralLens combines <span className="text-zinc-200">pgvector</span>{' '}
                semantic search with PostgreSQL full-text ranking to stream
                verifiable answers backed by exact page-level citations.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href={isAuthenticated ? '/chat' : '/signup'}
                  className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
                >
                  Start Chatting Free
                </Link>
                <a
                  href="#how-it-works"
                  className="rounded-xl border border-zinc-700 bg-zinc-900/60 px-5 py-3 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-900"
                >
                  See How It Works
                </a>
              </div>
            </div>

            {/* Static UI Preview Card */}
            <div className="w-full max-w-lg flex-1">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 shadow-2xl">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                      Q4-Financial-Report.pdf
                    </span>
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      v2 · READY
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500">Page 1</span>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="ml-auto max-w-[85%] rounded-xl border border-emerald-500/30 bg-emerald-600/20 px-3.5 py-2 text-xs text-zinc-100">
                    What was the Q4 net revenue and YoY growth?
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 text-xs leading-relaxed text-zinc-200">
                    Q4 net revenue reached <span className="font-semibold text-zinc-50">$48.2M</span>,
                    representing a <span className="font-semibold text-zinc-50">24.5% YoY</span>{' '}
                    increase compared to Q4 prior year{' '}
                    <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      [1]
                    </span>
                    .
                  </div>

                  {/* Mini Source Inspector Preview */}
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-emerald-400">
                        Source Inspector · Citation [1]
                      </span>
                      <span className="text-zinc-400">v2 · Page 1</span>
                    </div>
                    <div className="mt-2 overflow-hidden rounded-lg border border-zinc-800 text-[11px]">
                      <table className="w-full border-collapse text-left">
                        <thead className="bg-zinc-900 text-zinc-300">
                          <tr>
                            <th className="px-2.5 py-1.5">Metric</th>
                            <th className="px-2.5 py-1.5">Q4 Actual</th>
                            <th className="px-2.5 py-1.5">YoY</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70 text-zinc-400">
                          <tr>
                            <td className="px-2.5 py-1.5 text-zinc-200">
                              Net Revenue
                            </td>
                            <td className="px-2.5 py-1.5">$48.2M</td>
                            <td className="px-2.5 py-1.5 text-emerald-300">
                              +24.5%
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2 — Core RAG & Parsing Capabilities (Bento Grid) */}
        <section
          id="capabilities"
          className="border-b border-zinc-800/80 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                Capabilities
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100">
                Built for structured PDFs, not just plain text
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                Standard chunkers shred tables and lose page context. ViralLens
                preserves structure from ingestion through citation inspection.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {CAPABILITIES.map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 transition hover:border-zinc-700"
                >
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    {item.badge}
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-zinc-100">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 3 — Privacy, Versioning & Guardrails (Security Architecture) */}
        <section
          id="security"
          className="border-b border-zinc-800/80 bg-zinc-900/20 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                Security Architecture
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100">
                Privacy, versioning, and guardrails enforced at the data layer
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                Strict isolation and lifecycle guarantees so stale versions,
                deleted files, and prompt injections never leak into answers.
              </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {SECURITY_PILLARS.map((pillar) => (
                <div
                  key={pillar.title}
                  className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-950 p-6"
                >
                  <code className="w-fit rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300">
                    {pillar.code}
                  </code>
                  <h3 className="mt-4 text-base font-semibold text-zinc-100">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                    {pillar.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 4 — How It Works (3-Step Pipeline) */}
        <section
          id="how-it-works"
          className="border-b border-zinc-800/80 py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                  How It Works
                </p>
                <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100">
                  From raw PDF to verified answer in three steps
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                {STACK_PILLS.map((tech) => (
                  <span
                    key={tech}
                    className="rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs font-medium text-zinc-300"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {PIPELINE_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6"
                >
                  <span className="font-mono text-2xl font-semibold text-emerald-400">
                    {item.step}.
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-zinc-100">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 5 — Contact & Footer */}
        <section id="contact" className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-10 rounded-3xl border border-zinc-800 bg-zinc-900/40 p-8 sm:p-12 lg:grid-cols-2 lg:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                  Contact
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl">
                  Questions, feedback, or self-hosting inquiries?
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                  Reach out about custom deployments, ingestion pipelines, or
                  feedback on ViralLens Document Chat.
                </p>

                <div className="mt-6 space-y-2.5 text-xs text-zinc-300">
                  <p>
                    Email:{' '}
                    <a
                      href="mailto:shubh79.nolan@gmail.com"
                      className="font-medium text-emerald-400 hover:text-emerald-300"
                    >
                      shubh79.nolan@gmail.com
                    </a>
                  </p>
                  <p className="text-zinc-500">
                    Or jump straight into your{' '}
                    <Link
                      href={isAuthenticated ? '/chat' : '/signup'}
                      className="text-zinc-300 underline underline-offset-4 hover:text-emerald-300"
                    >
                      {isAuthenticated ? 'workspace' : 'free account'}
                    </Link>
                    .
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-6 sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Direct Email
                </p>
                <p className="mt-2 font-mono text-base font-medium text-zinc-100">
                  shubh79.nolan@gmail.com
                </p>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Opens your default mail client with a pre-filled subject line,
                  or copy the address directly.
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href="mailto:shubh79.nolan@gmail.com?subject=ViralLens%20Document%20Chat%20Inquiry"
                    className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
                  >
                    Mail Us Directly →
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    className="rounded-xl border border-zinc-700 bg-zinc-900/70 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-900"
                  >
                    {copiedEmail ? 'Copied!' : 'Copy Email'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800/80 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="font-medium text-zinc-300">
              ViralLens · Document Chat
            </span>
          </div>
          <p>
            Tenant-isolated hybrid RAG with PostgreSQL, pgvector, and Gemini.
          </p>
        </div>
      </footer>
    </div>
  );
}
