import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export const BOOTSTRAP_TOKEN_BYTES = 32;
export const BOOTSTRAP_TOKEN_TTL_MS = 5 * 60 * 1000;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BootstrapTokenErrorCode =
  "invalid_input" | "not_found" | "already_revoked" | "database_error";

export class BootstrapTokenError extends Error {
  readonly code: BootstrapTokenErrorCode;

  constructor(
    code: BootstrapTokenErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "BootstrapTokenError";
    this.code = code;
  }
}

type DatabaseError = {
  message: string;
  code?: string | null;
};

type IssuedTokenRow = {
  id: string;
  machine_id: string;
  issued_at: string;
  expires_at: string;
};

type TokenRow = {
  id: string;
  machine_id: string;
  expires_at: string;
  revoked_at: string | null;
};

type MachineRow = {
  id: string;
  state: string;
  revoked_at: string | null;
};

type RevokedTokenRow = {
  id: string;
  machine_id: string;
  revoked_at: string;
};

type TokenLookupRow = {
  id: string;
  revoked_at: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isValidToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isIssuedTokenRow(value: unknown): value is IssuedTokenRow {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.machine_id === "string" &&
    typeof value.issued_at === "string" &&
    typeof value.expires_at === "string"
  );
}

function isTokenRow(value: unknown): value is TokenRow {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.machine_id === "string" &&
    typeof value.expires_at === "string" &&
    isNullableString(value.revoked_at)
  );
}

function isMachineRow(value: unknown): value is MachineRow {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.state === "string" &&
    isNullableString(value.revoked_at)
  );
}

function isRevokedTokenRow(value: unknown): value is RevokedTokenRow {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.machine_id === "string" &&
    typeof value.revoked_at === "string"
  );
}

function isTokenLookupRow(value: unknown): value is TokenLookupRow {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isNullableString(value.revoked_at)
  );
}

function mapDatabaseError(error: DatabaseError): BootstrapTokenError {
  switch (error.code) {
    case "23503":
      return new BootstrapTokenError("not_found", "Machine not found", {
        cause: error,
      });
    case "22P02":
      return new BootstrapTokenError("invalid_input", "Invalid token id", {
        cause: error,
      });
    case "22023":
    case "23514":
      return new BootstrapTokenError("invalid_input", error.message, {
        cause: error,
      });
    default:
      return new BootstrapTokenError("database_error", error.message, {
        cause: error,
      });
  }
}

export function generateBootstrapToken(): string {
  return randomBytes(BOOTSTRAP_TOKEN_BYTES).toString("base64url");
}

export function hashBootstrapToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function computeBootstrapTokenExpiry(
  issuedAt: Date | number = Date.now(),
): Date {
  const issuedAtMs = issuedAt instanceof Date ? issuedAt.getTime() : issuedAt;
  return new Date(issuedAtMs + BOOTSTRAP_TOKEN_TTL_MS);
}

export function isBootstrapTokenExpired(
  expiresAt: string | Date,
  now: Date | number = Date.now(),
): boolean {
  const expiresAtMs =
    expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  const nowMs = now instanceof Date ? now.getTime() : now;

  if (!Number.isFinite(expiresAtMs) || !Number.isFinite(nowMs)) {
    return true;
  }

  return expiresAtMs <= nowMs;
}

export type IssueBootstrapTokenInput = {
  machineId: string;
};

export type IssuedBootstrapToken = {
  id: string;
  machineId: string;
  token: string;
  issuedAt: string;
  expiresAt: string;
};

export async function issueBootstrapToken(
  input: IssueBootstrapTokenInput,
): Promise<IssuedBootstrapToken> {
  const machineId: unknown = input?.machineId;

  if (!isUuid(machineId)) {
    throw new BootstrapTokenError("invalid_input", "machineId must be a UUID");
  }

  const token = generateBootstrapToken();
  const tokenHash = hashBootstrapToken(token);
  const issuedAt = new Date();
  const expiresAt = computeBootstrapTokenExpiry(issuedAt);

  const client = createServiceRoleClient();
  const { data, error } = await client
    .from("machine_tokens")
    .insert({
      machine_id: machineId,
      token_hash: tokenHash,
      issued_at: issuedAt.toISOString(),
      expires_at: expiresAt.toISOString(),
    })
    .select("id, machine_id, issued_at, expires_at")
    .single();

  if (error) {
    throw mapDatabaseError(error);
  }

  if (!isIssuedTokenRow(data)) {
    throw new BootstrapTokenError(
      "database_error",
      "Token issuance returned an invalid row",
    );
  }

  return {
    id: data.id,
    machineId: data.machine_id,
    token,
    issuedAt: data.issued_at,
    expiresAt: data.expires_at,
  };
}

export type VerifyBootstrapTokenFailureReason =
  | "invalid_token"
  | "not_found"
  | "expired"
  | "revoked"
  | "machine_revoked"
  | "database_error";

export type VerifyBootstrapTokenResult =
  | {
      ok: true;
      tokenId: string;
      machineId: string;
      expiresAt: string;
    }
  | {
      ok: false;
      reason: VerifyBootstrapTokenFailureReason;
    };

export async function verifyBootstrapToken(
  token: unknown,
): Promise<VerifyBootstrapTokenResult> {
  if (!isValidToken(token)) {
    return { ok: false, reason: "invalid_token" };
  }

  const tokenHash = hashBootstrapToken(token);
  const client = createServiceRoleClient();
  const { data: tokenData, error: tokenError } = await client
    .from("machine_tokens")
    .select("id, machine_id, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (tokenError) {
    return { ok: false, reason: "database_error" };
  }

  if (tokenData === null || tokenData === undefined) {
    return { ok: false, reason: "not_found" };
  }

  if (!isTokenRow(tokenData)) {
    return { ok: false, reason: "database_error" };
  }

  if (tokenData.revoked_at !== null) {
    return { ok: false, reason: "revoked" };
  }

  if (isBootstrapTokenExpired(tokenData.expires_at)) {
    return { ok: false, reason: "expired" };
  }

  const { data: machineData, error: machineError } = await client
    .from("machines")
    .select("id, state, revoked_at")
    .eq("id", tokenData.machine_id)
    .maybeSingle();

  if (machineError) {
    return { ok: false, reason: "database_error" };
  }

  if (machineData === null || machineData === undefined) {
    return { ok: false, reason: "not_found" };
  }

  if (!isMachineRow(machineData)) {
    return { ok: false, reason: "database_error" };
  }

  if (machineData.revoked_at !== null || machineData.state === "revoked") {
    return { ok: false, reason: "machine_revoked" };
  }

  return {
    ok: true,
    tokenId: tokenData.id,
    machineId: tokenData.machine_id,
    expiresAt: tokenData.expires_at,
  };
}

export type RevokeBootstrapTokenInput = { tokenId: string } | { token: string };

export type RevokedBootstrapToken = {
  id: string;
  machineId: string;
  revokedAt: string;
};

export async function revokeBootstrapToken(
  input: RevokeBootstrapTokenInput,
): Promise<RevokedBootstrapToken> {
  const candidate = input as {
    tokenId?: unknown;
    token?: unknown;
  } | null;
  const tokenId = candidate?.tokenId ?? null;
  const rawToken = candidate?.token ?? null;

  if (tokenId !== null && rawToken !== null) {
    throw new BootstrapTokenError(
      "invalid_input",
      "Provide either tokenId or token",
    );
  }

  let column: "id" | "token_hash";
  let value: string;

  if (tokenId !== null) {
    if (!isUuid(tokenId)) {
      throw new BootstrapTokenError("invalid_input", "tokenId must be a UUID");
    }
    column = "id";
    value = tokenId;
  } else if (rawToken !== null) {
    if (!isValidToken(rawToken)) {
      throw new BootstrapTokenError("invalid_input", "token is invalid");
    }
    column = "token_hash";
    value = hashBootstrapToken(rawToken);
  } else {
    throw new BootstrapTokenError(
      "invalid_input",
      "tokenId or token is required",
    );
  }

  const revokedAt = new Date().toISOString();
  const client = createServiceRoleClient();
  const { data, error } = await client
    .from("machine_tokens")
    .update({ revoked_at: revokedAt })
    .eq(column, value)
    .is("revoked_at", null)
    .select("id, machine_id, revoked_at")
    .maybeSingle();

  if (error) {
    throw mapDatabaseError(error);
  }

  if (data !== null && data !== undefined) {
    if (!isRevokedTokenRow(data)) {
      throw new BootstrapTokenError(
        "database_error",
        "Token revoke returned an invalid row",
      );
    }

    return {
      id: data.id,
      machineId: data.machine_id,
      revokedAt: data.revoked_at,
    };
  }

  const { data: existing, error: lookupError } = await client
    .from("machine_tokens")
    .select("id, revoked_at")
    .eq(column, value)
    .maybeSingle();

  if (lookupError) {
    throw mapDatabaseError(lookupError);
  }

  if (existing === null || existing === undefined) {
    throw new BootstrapTokenError("not_found", "Token not found");
  }

  if (!isTokenLookupRow(existing)) {
    throw new BootstrapTokenError(
      "database_error",
      "Token lookup returned an invalid row",
    );
  }

  if (existing.revoked_at !== null) {
    throw new BootstrapTokenError(
      "already_revoked",
      "Token is already revoked",
    );
  }

  throw new BootstrapTokenError("database_error", "Token revoke did not apply");
}
