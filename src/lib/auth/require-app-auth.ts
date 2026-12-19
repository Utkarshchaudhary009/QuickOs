export function isProtectedAppPath(pathname: string): boolean {
  return pathname === "/app" || pathname.startsWith("/app/");
}

export async function protectAppRoute(
  auth: { protect: () => Promise<unknown> },
  pathname: string,
): Promise<void> {
  if (isProtectedAppPath(pathname)) {
    await auth.protect();
  }
}
