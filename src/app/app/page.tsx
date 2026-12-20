import { requireUser } from "@/lib/auth/require-user";
import { listMachines } from "@/lib/machines/service";
import { CreateMachineForm } from "./create-form";
import { MachineList } from "./machine-list";

export default async function AppPage() {
  const [userId, machines] = await Promise.all([requireUser(), listMachines()]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-8 px-6 py-12 sm:py-16">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-400">
          QuickOS workspace
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Your machines
        </h1>
        <p className="text-base leading-relaxed text-zinc-300">
          Create a machine or revoke one you no longer need. Revoking is
          immediate and cannot be undone.
        </p>
      </header>

      <section
        aria-labelledby="create-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5"
      >
        <h2 id="create-heading" className="text-base font-semibold">
          Create a machine
        </h2>
        <div className="mt-3">
          <CreateMachineForm />
        </div>
      </section>

      <section aria-labelledby="machines-heading">
        <h2 id="machines-heading" className="text-base font-semibold">
          Machines
        </h2>
        <MachineList machines={machines} />
      </section>

      <footer className="mt-4 border-t border-zinc-800 pt-4">
        <p className="text-xs text-zinc-400">
          Account ID{" "}
          <span className="break-all font-mono text-zinc-300">{userId}</span>
        </p>
      </footer>
    </main>
  );
}
