import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuickOS",
  description: "Turn a hosted Linux runtime into a ready-to-use dev machine.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-50 antialiased">
        <ClerkProvider
          localization={{
            signIn: {
              start: {
                title: "Sign in to QuickOS",
              },
            },
            signUp: {
              start: {
                title: "Create your QuickOS account",
              },
            },
          }}
        >
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
