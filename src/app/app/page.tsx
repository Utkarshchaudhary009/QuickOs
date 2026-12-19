import { requireUser } from "@/lib/auth/require-user";
import { ensureProfileForUser } from "@/lib/profiles/profile-store";

export default async function AppPage() {
  const userId = await requireUser();
  await ensureProfileForUser(userId);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-8 px-6 py-12 sm:py-16">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-400">
          QuickOS workspace
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          You are signed in
        </h1>
        <p className="text-base leading-relaxed text-zinc-300">
          Your profile is ready. Machines will appear here in the next step.
        </p>
      </header>

      <section
        aria-labelledby="account-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5"
      >
        <h2 id="account-heading" className="text-base font-semibold">
          Account
        </h2>
        <p className="mt-2 break-all font-mono text-sm text-zinc-300">
          {userId}
        </p>
      </section>

      <section
        aria-labelledby="machines-heading"
        className="rounded-xl border border-zinc-800 p-5"
      >
        <h2 id="machines-heading" className="text-base font-semibold">
          Machines
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          No machines yet. Machine management arrives in the next step.
        </p>
      </section>
    </main>
  );
}
