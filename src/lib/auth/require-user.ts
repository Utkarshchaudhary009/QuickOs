import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { ensureProfileForUser } from "@/lib/profiles/profile-store";

export async function requireUser(): Promise<string> {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  await ensureProfileForUser(userId);
  return userId;
}
