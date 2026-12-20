"use client";

export default function AppError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-4 px-6 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">
        We could not load your workspace
      </h1>
      <p className="text-base leading-relaxed text-zinc-300">
        Try again. If the problem continues, reload the page.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="min-h-11 w-fit rounded-lg bg-zinc-50 px-4 py-2 font-medium text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-50"
      >
        Try again
      </button>
    </main>
  );
}
