export default function AppLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-8 px-6 py-12 sm:py-16"
    >
      <div className="flex flex-col gap-3">
        <div className="h-4 w-36 animate-pulse rounded bg-zinc-800 motion-reduce:animate-none" />
        <div className="h-9 w-64 animate-pulse rounded bg-zinc-800 motion-reduce:animate-none" />
        <div className="h-4 w-full max-w-md animate-pulse rounded bg-zinc-800 motion-reduce:animate-none" />
      </div>
      <div className="h-24 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60 motion-reduce:animate-none" />
      <div className="h-24 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60 motion-reduce:animate-none" />
      <span role="status" className="text-sm text-zinc-400">
        Loading workspace
      </span>
    </main>
  );
}
