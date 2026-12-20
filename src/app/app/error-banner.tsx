export function ErrorBanner({
  id,
  children,
}: {
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <p
      id={id}
      role="alert"
      className="w-full rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-sm text-red-200"
    >
      {children}
    </p>
  );
}
