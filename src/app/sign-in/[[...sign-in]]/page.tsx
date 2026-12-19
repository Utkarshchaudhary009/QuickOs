import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthFallback } from "../../auth-fallback";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center">
      <Suspense fallback={<AuthFallback label="Loading sign in" />}>
        <SignIn />
      </Suspense>
    </main>
  );
}
