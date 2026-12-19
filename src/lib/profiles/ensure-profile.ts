export type ProfileUpsertError = {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
};

export type ProfileSupabaseClient = {
  from(table: "profiles"): {
    upsert(
      values: { clerk_user_id: string },
      options: { onConflict: "clerk_user_id"; ignoreDuplicates: true },
    ): PromiseLike<{ error: ProfileUpsertError | null }>;
  };
};

export async function ensureProfile(
  client: ProfileSupabaseClient,
  clerkUserId: string,
): Promise<void> {
  if (clerkUserId.trim().length === 0) {
    throw new Error("clerkUserId is required");
  }

  const { error } = await client
    .from("profiles")
    .upsert(
      { clerk_user_id: clerkUserId },
      { onConflict: "clerk_user_id", ignoreDuplicates: true },
    );

  if (error) {
    throw new Error(`Unable to ensure profile: ${error.message}`, {
      cause: error,
    });
  }
}
