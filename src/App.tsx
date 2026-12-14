import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { CheckCircle2, Flame, ShieldAlert, Terminal, UserCheck } from 'lucide-react';
import {
  db,
  firebaseConfig,
  isFirebaseConfigured,
  usingEmulators,
} from './lib/firebase';
import { useAuth } from './hooks/useAuth';

export default function App() {
  const { user, loading, error, signInGuest, signInWithGoogle, logout } = useAuth();
  const [pingStatus, setPingStatus] = useState<string | null>(null);

  const testFirestore = async () => {
    if (!db) {
      setPingStatus('Firebase is not configured yet. Run `pnpm setup` first.');
      return;
    }
    setPingStatus('Checking Firestore connection...');
    try {
      const snap = await getDoc(doc(db, '_health', 'ping'));
      setPingStatus(
        snap.exists()
          ? 'Connected! Found _health/ping document.'
          : 'Connected! Firestore responded (no _health/ping doc yet, which is normal).',
      );
    } catch (err) {
      setPingStatus(
        `Firestore check failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl space-y-6">
        <header className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-amber-400 text-sm font-medium">
              <Flame className="h-4 w-4" />
              <span>Firebase + Vite + Tailwind Starter</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white">
              __APP_NAME__
            </h1>
          </div>
          {usingEmulators && (
            <span className="rounded-full bg-indigo-500/20 border border-indigo-400/30 px-3 py-1 text-xs font-medium text-indigo-300">
              Emulators Active
            </span>
          )}
        </header>

        <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {isFirebaseConfigured ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span className="text-emerald-300">
                  Firebase configured ({firebaseConfig.projectId})
                </span>
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                <span className="text-amber-300">
                  Firebase not configured yet
                </span>
              </>
            )}
          </div>

          {!isFirebaseConfigured && (
            <p className="text-sm text-slate-400 flex items-center gap-2">
              <Terminal className="h-4 w-4 shrink-0" />
              <span>
                Run <code className="text-slate-200">pnpm setup</code> in PowerShell
                to create your Firebase project and generate{' '}
                <code className="text-slate-200">.env.local</code>.
              </span>
            </p>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-sky-400" />
              <span>Authentication</span>
            </h2>
            {loading ? (
              <p className="text-xs text-slate-400">Checking auth state...</p>
            ) : user ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-300 break-all">
                  Signed in as{' '}
                  <span className="font-mono text-sky-300">
                    {user.email ?? user.uid}
                  </span>
                </p>
                <button
                  onClick={logout}
                  className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 transition cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={signInGuest}
                  disabled={!isFirebaseConfigured}
                  className="rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-slate-950 transition cursor-pointer"
                >
                  Guest Sign-In
                </button>
                <button
                  onClick={signInWithGoogle}
                  disabled={!isFirebaseConfigured}
                  className="rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-slate-100 transition cursor-pointer"
                >
                  Google Sign-In
                </button>
              </div>
            )}
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Firestore Connectivity
            </h2>
            <button
              onClick={testFirestore}
              disabled={!isFirebaseConfigured}
              className="rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-slate-950 transition cursor-pointer"
            >
              Ping Firestore
            </button>
            {pingStatus && (
              <p className="text-xs text-slate-300 leading-relaxed">{pingStatus}</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
