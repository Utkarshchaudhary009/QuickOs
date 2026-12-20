import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ensureProfileForUser } from "@/lib/profiles/profile-store";

export const requireUser = cache(async (): Promise<string> => {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  await ensureProfileForUser(userId);
  return userId;
});
