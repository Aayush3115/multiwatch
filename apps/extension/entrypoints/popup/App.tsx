import { PlatformBadge } from '../../components/PlatformBadge.js';

export default function App() {
  return (
    <main className="w-80 bg-zinc-950 p-4 text-zinc-100">
      <header className="flex items-center gap-3 border-b border-zinc-800 pb-3">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-purple-600 to-emerald-500 text-sm font-bold text-white shadow-sm"
          aria-hidden="true"
        >
          CL
        </div>
        <div>
          <h1 className="text-base font-semibold leading-tight tracking-tight">CrossLive</h1>
          <p className="text-xs text-zinc-400">Twitch &amp; Kick Unified Viewing</p>
        </div>
      </header>

      <section className="mt-3 space-y-3">
        <div className="flex items-center gap-2">
          <PlatformBadge platform="twitch" />
          <PlatformBadge platform="kick" />
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3">
          <p className="text-xs font-medium text-emerald-400">Extension installed</p>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            CrossLive is ready for development. Unified Following and Chat will appear here once
            configured.
          </p>
        </div>

        <div className="rounded-lg border border-dashed border-zinc-700 bg-zinc-900/40 p-3">
          <p className="text-xs font-medium text-zinc-300">Account Connections</p>
          <p className="mt-1 text-xs text-zinc-500">
            Twitch and Kick account linking settings will be available in a future update.
          </p>
        </div>
      </section>
    </main>
  );
}
