export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="min-h-dvh grid place-items-center p-6 bg-slate-50">
      <div className="max-w-sm text-center space-y-4">
        <img src="/icons/icon-192.png" alt="" width={72} height={72} className="mx-auto rounded-2xl" />
        <h1 className="text-xl font-semibold text-slate-900">You&apos;re offline</h1>
        <p className="text-slate-600">
          Patient data is never stored on this device, so it can&apos;t be shown without a connection.
          Reconnect and try again.
        </p>
        {/* A full page load (not client navigation) is the point: it re-tries the network. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-block rounded-lg bg-teal-700 px-4 py-2 font-medium text-white">
          Retry
        </a>
      </div>
    </main>
  );
}
