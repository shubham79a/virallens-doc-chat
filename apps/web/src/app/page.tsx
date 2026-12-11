'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthUser, api } from '@/lib/api';

export default function HomePage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    await api.logout();
    setUser(null);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 shadow-xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          ViralLens RAG Document Chat
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-zinc-100">
          Private, Citation-Grounded Document Chat
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Upload versioned PDFs and ask questions backed by page-level
          citations.
        </p>

        <div className="mt-6 border-t border-zinc-800 pt-6">
          {loading ? (
            <p className="text-sm text-zinc-400">Checking session...</p>
          ) : user ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-zinc-400">Signed in as</p>
                <p className="text-sm font-medium text-zinc-100">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Link
                href="/login"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                Create account
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
