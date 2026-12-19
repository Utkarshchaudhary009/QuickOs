import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { ensureProfile } from "./ensure-profile";

export async function ensureProfileForUser(clerkUserId: string): Promise<void> {
  const client = createServiceRoleClient();
  await ensureProfile(client, clerkUserId);
}
