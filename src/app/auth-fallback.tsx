export function AuthFallback({ label }: { label: string }) {
  return (
    <div
      aria-busy="true"
      className="flex w-full flex-col items-center justify-center gap-4 px-6 py-16"
    >
      <div className="h-80 w-full max-w-sm animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/60 motion-reduce:animate-none" />
      <p role="status" className="text-sm text-zinc-300">
        {label}
      </p>
    </div>
  );
}
