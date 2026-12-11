'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';

interface AuthFormProps {
  mode: 'login' | 'signup';
}

const SYSTEM_HIGHLIGHTS = [
  {
    title: 'Table-Aware PDF Indexing',
    detail: 'Preserves Markdown tables and repeats headers across chunks.',
  },
  {
    title: 'Hybrid pgvector + Full-Text Search',
    detail: 'Combines semantic similarity with exact keyword ranking.',
  },
  {
    title: 'SQL-Level Tenant Isolation',
    detail: 'Strict user_id filtering and verifiable page-level citations.',
  },
];

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);

  const isSignup = mode === 'signup';

  useEffect(() => {
    let active = true;
    api
      .me()
      .then(() => {
        if (active) {
          router.replace('/chat');
        }
      })
      .catch(() => {
        // Not signed in; remain on auth page
      });

    api
      .health()
      .then((res) => {
        if (active) {
          setApiConnected(res.status === 'ok' && res.database === 'connected');
        }
      })
      .catch(() => {
        if (active) setApiConnected(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (isSignup) {
        await api.signup(email, password);
      } else {
        await api.login(email, password);
      }
      router.push('/chat');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldErrors = err.details
          ? Object.values(err.details).flat().filter(Boolean)
          : [];
        setError(fieldErrors.length > 0 ? fieldErrors.join(' ') : err.message);
      } else {
        setError('Unable to reach the server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.12),_transparent_60%)]" />

      {/* Top Navigation */}
      <header className="relative z-10 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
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

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs font-medium text-zinc-400 transition hover:text-zinc-100"
            >
              ← Back to Home
            </Link>
            <Link
              href={isSignup ? '/login' : '/signup'}
              className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-900"
            >
              {isSignup ? 'Sign in' : 'Create account'}
            </Link>
          </div>
        </div>
      </header>

      {/* Main Split Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="grid w-full max-w-4xl items-center gap-10 lg:grid-cols-2 lg:gap-12">
          {/* Left: System Context Panel */}
          <div className="hidden lg:block">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Tenant-Isolated RAG · Page-Level Citations
            </div>

            <h2 className="mt-5 text-3xl font-semibold tracking-tight text-zinc-50">
              {isSignup
                ? 'Launch your private document workspace.'
                : 'Welcome back to your document workspace.'}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">
              Upload versioned PDFs, ask questions across your library, and
              verify every answer with inline source citations.
            </p>

            <div className="mt-7 space-y-3">
              {SYSTEM_HIGHLIGHTS.map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3.5"
                >
                  <p className="text-xs font-semibold text-zinc-100">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">{item.detail}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-2 text-xs text-zinc-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  apiConnected === true
                    ? 'bg-emerald-400'
                    : apiConnected === false
                      ? 'bg-red-400'
                      : 'bg-zinc-500 animate-pulse'
                }`}
              />
              <span>
                {apiConnected === true
                  ? 'API & PostgreSQL pgvector connected'
                  : apiConnected === false
                    ? 'API offline — start apps/api on port 4000'
                    : 'Checking API connection...'}
              </span>
            </div>
          </div>

          {/* Right: Auth Card */}
          <div className="mx-auto w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/75 p-8 shadow-2xl">
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                {isSignup ? 'Get Started' : 'Workspace Access'}
              </p>
              <h1 className="mt-2 text-2xl font-semibold text-zinc-100">
                {isSignup ? 'Create your account' : 'Sign in to ViralLens'}
              </h1>
              <p className="mt-1 text-sm text-zinc-400">
                {isSignup
                  ? 'Start chatting with your private PDF documents.'
                  : 'Enter your email and password to open /chat.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-zinc-300"
                >
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-zinc-300"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={isSignup ? 8 : 1}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    isSignup ? 'Minimum 8 characters' : 'Your password'
                  }
                  className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? isSignup
                    ? 'Creating account...'
                    : 'Signing in...'
                  : isSignup
                    ? 'Create account'
                    : 'Sign in'}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-zinc-400">
              {isSignup
                ? 'Already have an account?'
                : "Don't have an account?"}{' '}
              <Link
                href={isSignup ? '/login' : '/signup'}
                className="font-medium text-emerald-400 hover:text-emerald-300"
              >
                {isSignup ? 'Sign in' : 'Sign up'}
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
