import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthFallback } from "../../auth-fallback";

export default function SignUpPage() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center">
      <Suspense fallback={<AuthFallback label="Loading sign up" />}>
        <SignUp />
      </Suspense>
    </main>
  );
}
