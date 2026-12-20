import type { MachineSummary } from "@/lib/machines/service";
import { MachineRow } from "./machine-row";

export function MachineList({ machines }: { machines: MachineSummary[] }) {
  if (machines.length === 0) {
    return (
      <p className="mt-2 text-sm text-zinc-400">
        No machines yet. Create one above to get started.
      </p>
    );
  }

  return (
    <ul className="mt-3 flex flex-col gap-3">
      {machines.map((machine) => (
        <li key={machine.id}>
          <MachineRow machine={machine} />
        </li>
      ))}
    </ul>
  );
}
