import { getScaffoldCopy } from "@/lib/scaffold";

export default function Home() {
  const { heading, tagline } = getScaffoldCopy();

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">{heading}</h1>
      <p className="text-base leading-relaxed text-zinc-300">{tagline}</p>
    </main>
  );
}
