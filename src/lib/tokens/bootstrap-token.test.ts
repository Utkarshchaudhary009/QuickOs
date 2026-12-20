import { beforeEach, describe, expect, mock, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";

type TokenRecord = {
  id: string;
  machine_id: string;
  token_hash: string;
  issued_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
};

type MachineRecord = {
  id: string;
  state: string;
  revoked_at: string | null;
};

type DbError = {
  message: string;
  code?: string;
};

const MACHINE_ID = "11111111-1111-4111-8111-111111111111";

let tokens: TokenRecord[] = [];
let machines: MachineRecord[] = [];
let forcedError: { table: string; error: DbError } | null = null;

function consumeError(table: string): DbError | null {
  if (forcedError?.table !== table) {
    return null;
  }
  const error = forcedError.error;
  forcedError = null;
  return error;
}

function requireToken(index = 0): TokenRecord {
  const row = tokens[index];
  if (!row) {
    throw new Error("missing token row");
  }
  return row;
}

function projectRow(
  row: Record<string, unknown>,
  columns: string,
): Record<string, unknown> {
  const requested = columns
    .split(",")
    .map((column) => column.trim())
    .filter((column) => column.length > 0);
  if (requested.includes("*")) {
    return { ...row };
  }
  const projected: Record<string, unknown> = {};
  for (const column of requested) {
    if (column in row) {
      projected[column] = row[column];
    }
  }
  return projected;
}

function insertTokenRow(values: Record<string, unknown>, columns: string) {
  const row: TokenRecord = {
    id: randomUUID(),
    machine_id: String(values.machine_id),
    token_hash: String(values.token_hash),
    issued_at: String(values.issued_at),
    expires_at: String(values.expires_at),
    revoked_at: null,
    last_used_at: null,
  };
  tokens.push(row);
  return {
    data: projectRow(
      {
        id: row.id,
        machine_id: row.machine_id,
        issued_at: row.issued_at,
        expires_at: row.expires_at,
      },
      columns,
    ),
    error: null,
  };
}

function selectTokenMaybeSingle(
  column: string,
  value: string,
  columns: string,
) {
  const error = consumeError("machine_tokens");
  if (error) {
    return { data: null, error };
  }
  const row = tokens.find((token) =>
    column === "id"
      ? token.id === value
      : column === "token_hash"
        ? token.token_hash === value
        : false,
  );
  return {
    data: row
      ? projectRow(
          {
            id: row.id,
            machine_id: row.machine_id,
            expires_at: row.expires_at,
            revoked_at: row.revoked_at,
          },
          columns,
        )
      : null,
    error: null,
  };
}

function selectMachineMaybeSingle(
  column: string,
  value: string,
  columns: string,
) {
  const error = consumeError("machines");
  if (error) {
    return { data: null, error };
  }
  const row = machines.find((machine) =>
    column === "id" ? machine.id === value : false,
  );
  return {
    data: row
      ? projectRow(
          {
            id: row.id,
            state: row.state,
            revoked_at: row.revoked_at,
          },
          columns,
        )
      : null,
    error: null,
  };
}

function updateTokenMaybeSingle(
  column: string,
  value: string,
  filterColumn: string,
  filterValue: unknown,
  values: Record<string, unknown>,
  columns: string,
) {
  const error = consumeError("machine_tokens");
  if (error) {
    return { data: null, error };
  }
  const matching = tokens.filter((token) => {
    const columnMatches =
      column === "id"
        ? token.id === value
        : column === "token_hash"
          ? token.token_hash === value
          : false;
    const filterMatches =
      filterColumn === "revoked_at" && filterValue === null
        ? token.revoked_at === null
        : false;
    return columnMatches && filterMatches;
  });
  const row = matching[0];
  if (!row) {
    return { data: null, error: null };
  }
  row.revoked_at = String(values.revoked_at);
  return {
    data: projectRow(
      {
        id: row.id,
        machine_id: row.machine_id,
        revoked_at: row.revoked_at,
      },
      columns,
    ),
    error: null,
  };
}

const fakeClient = {
  from(table: string) {
    if (table === "machine_tokens") {
      return {
        insert(values: Record<string, unknown>) {
          return {
            select(columns: string) {
              return {
                async single() {
                  const error = consumeError("machine_tokens");
                  if (error) {
                    return { data: null, error };
                  }
                  return insertTokenRow(values, columns);
                },
              };
            },
          };
        },
        select(columns: string) {
          return {
            eq(column: string, value: string) {
              return {
                async maybeSingle() {
                  return selectTokenMaybeSingle(column, value, columns);
                },
              };
            },
          };
        },
        update(values: Record<string, unknown>) {
          return {
            eq(column: string, value: string) {
              return {
                is(filterColumn: string, filterValue: unknown) {
                  return {
                    select(columns: string) {
                      return {
                        async maybeSingle() {
                          return updateTokenMaybeSingle(
                            column,
                            value,
                            filterColumn,
                            filterValue,
                            values,
                            columns,
                          );
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    }

    if (table === "machines") {
      return {
        select(columns: string) {
          return {
            eq(column: string, value: string) {
              return {
                async maybeSingle() {
                  return selectMachineMaybeSingle(column, value, columns);
                },
              };
            },
          };
        },
      };
    }

    throw new Error(`Unexpected table ${table}`);
  },
};

mock.module("server-only", () => ({}));
mock.module("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => fakeClient,
}));

const {
  BOOTSTRAP_TOKEN_TTL_MS,
  BootstrapTokenError,
  computeBootstrapTokenExpiry,
  generateBootstrapToken,
  hashBootstrapToken,
  isBootstrapTokenExpired,
  issueBootstrapToken,
  revokeBootstrapToken,
  verifyBootstrapToken,
} = await import("./bootstrap-token");

async function expectBootstrapError(
  promise: Promise<unknown>,
  code: InstanceType<typeof BootstrapTokenError>["code"],
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(BootstrapTokenError);
  expect((caught as InstanceType<typeof BootstrapTokenError>).code).toBe(code);
}

beforeEach(() => {
  tokens = [];
  machines = [{ id: MACHINE_ID, state: "running", revoked_at: null }];
  forcedError = null;
});

describe("bootstrap token helpers", () => {
  test("generates 32 random bytes as a 43-character opaque token", () => {
    const first = generateBootstrapToken();
    const second = generateBootstrapToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(first, "base64url").length).toBe(32);
    expect(first).not.toBe(second);
  });

  test("hashes tokens as lowercase SHA-256 hex digests", () => {
    const token = generateBootstrapToken();
    const expected = createHash("sha256").update(token, "utf8").digest("hex");
    const hash = hashBootstrapToken(token);

    expect(hash).toBe(expected);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
  });

  test("computes a five-minute token expiry", () => {
    const issuedAt = new Date("2026-12-20T12:00:00.000Z");

    expect(BOOTSTRAP_TOKEN_TTL_MS).toBe(300_000);
    expect(computeBootstrapTokenExpiry(issuedAt).toISOString()).toBe(
      "2026-12-20T12:05:00.000Z",
    );
    expect(computeBootstrapTokenExpiry(issuedAt.getTime()).toISOString()).toBe(
      "2026-12-20T12:05:00.000Z",
    );
  });

  test("decides expiry at past, boundary, future, and invalid instants", () => {
    const now = new Date("2026-12-20T12:00:00.000Z");

    expect(isBootstrapTokenExpired("2026-12-20T11:59:59.999Z", now)).toBe(true);
    expect(isBootstrapTokenExpired("2026-12-20T12:00:00.000Z", now)).toBe(true);
    expect(isBootstrapTokenExpired("2026-12-20T12:00:00.001Z", now)).toBe(
      false,
    );
    expect(isBootstrapTokenExpired("not-a-date", now)).toBe(true);
  });
});

describe("issueBootstrapToken", () => {
  test("issues a token and stores only its SHA-256 hash", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    const stored = requireToken();
    const expectedHash = createHash("sha256")
      .update(issued.token, "utf8")
      .digest("hex");

    expect(issued.machineId).toBe(MACHINE_ID);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(stored.id).toBe(issued.id);
    expect(stored.machine_id).toBe(MACHINE_ID);
    expect(stored.token_hash).toBe(expectedHash);
    expect(stored.token_hash).toBe(hashBootstrapToken(issued.token));
    expect(stored.token_hash).not.toBe(issued.token);
    expect(JSON.stringify(tokens)).not.toContain(issued.token);
    expect(stored.revoked_at).toBeNull();
    expect(issued.issuedAt).toBe(stored.issued_at);
    expect(issued.expiresAt).toBe(stored.expires_at);
  });

  test("sets expires_at exactly five minutes after issued_at", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });

    expect(Date.parse(issued.expiresAt) - Date.parse(issued.issuedAt)).toBe(
      BOOTSTRAP_TOKEN_TTL_MS,
    );
  });

  test("rejects malformed machine ids without storing a token", async () => {
    await expectBootstrapError(
      issueBootstrapToken({ machineId: "not-a-uuid" }),
      "invalid_input",
    );
    await expectBootstrapError(
      issueBootstrapToken({ machineId: "" }),
      "invalid_input",
    );
    expect(tokens).toHaveLength(0);
  });

  test("maps issue database errors and missing machines", async () => {
    forcedError = {
      table: "machine_tokens",
      error: { message: "connection failed", code: "08006" },
    };
    await expectBootstrapError(
      issueBootstrapToken({ machineId: MACHINE_ID }),
      "database_error",
    );

    forcedError = {
      table: "machine_tokens",
      error: { message: "foreign key violation", code: "23503" },
    };
    await expectBootstrapError(
      issueBootstrapToken({ machineId: MACHINE_ID }),
      "not_found",
    );
    expect(tokens).toHaveLength(0);
  });
});

describe("verifyBootstrapToken", () => {
  test("returns typed success with the machine for a valid token", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });

    const result = await verifyBootstrapToken(issued.token);

    expect(result).toEqual({
      ok: true,
      tokenId: issued.id,
      machineId: MACHINE_ID,
      expiresAt: issued.expiresAt,
    });
  });

  test("rejects malformed and unknown tokens", async () => {
    expect(await verifyBootstrapToken("not-a-token")).toEqual({
      ok: false,
      reason: "invalid_token",
    });
    expect(await verifyBootstrapToken(42)).toEqual({
      ok: false,
      reason: "invalid_token",
    });
    expect(await verifyBootstrapToken(generateBootstrapToken())).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  test("rejects expired tokens", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    requireToken().expires_at = "2020-01-01T00:00:00.000Z";

    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  test("rejects revoked tokens", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    requireToken().revoked_at = "2026-12-20T12:00:00.000Z";

    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "revoked",
    });
  });

  test("rejects tokens for revoked machines", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    const machine = machines[0];
    if (!machine) {
      throw new Error("missing machine row");
    }

    machine.revoked_at = "2026-12-20T12:00:00.000Z";
    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "machine_revoked",
    });

    machine.revoked_at = null;
    machine.state = "revoked";
    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "machine_revoked",
    });
  });

  test("returns database_error when the token lookup fails", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    forcedError = {
      table: "machine_tokens",
      error: { message: "connection failed", code: "08006" },
    };

    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "database_error",
    });
  });

  test("returns database_error when the machine lookup fails", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    forcedError = {
      table: "machines",
      error: { message: "connection failed", code: "08006" },
    };

    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "database_error",
    });
  });
});

describe("revokeBootstrapToken", () => {
  test("revokes a token by id and rejects later verification", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });

    const revoked = await revokeBootstrapToken({ tokenId: issued.id });

    expect(revoked.id).toBe(issued.id);
    expect(revoked.machineId).toBe(MACHINE_ID);
    expect(requireToken().revoked_at).toBe(revoked.revokedAt);
    expect(requireToken().revoked_at).not.toBeNull();
    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "revoked",
    });
  });

  test("revokes a token by raw token without storing the raw token", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });

    const revoked = await revokeBootstrapToken({ token: issued.token });

    expect(revoked.id).toBe(issued.id);
    expect(revoked.machineId).toBe(MACHINE_ID);
    expect(requireToken().revoked_at).toBe(revoked.revokedAt);
    expect(requireToken().token_hash).toBe(hashBootstrapToken(issued.token));
    expect(await verifyBootstrapToken(issued.token)).toEqual({
      ok: false,
      reason: "revoked",
    });
  });

  test("rejects unknown token ids and unknown raw tokens", async () => {
    await expectBootstrapError(
      revokeBootstrapToken({
        tokenId: "44444444-4444-4444-8444-444444444444",
      }),
      "not_found",
    );
    await expectBootstrapError(
      revokeBootstrapToken({ token: generateBootstrapToken() }),
      "not_found",
    );
  });

  test("rejects already revoked tokens", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    const first = await revokeBootstrapToken({ tokenId: issued.id });

    await expectBootstrapError(
      revokeBootstrapToken({ tokenId: issued.id }),
      "already_revoked",
    );
    await expectBootstrapError(
      revokeBootstrapToken({ token: issued.token }),
      "already_revoked",
    );
    expect(requireToken().revoked_at).toBe(first.revokedAt);
  });

  test("rejects malformed revoke input", async () => {
    await expectBootstrapError(
      revokeBootstrapToken({ tokenId: "not-a-uuid" }),
      "invalid_input",
    );
    await expectBootstrapError(
      revokeBootstrapToken({ token: "not-a-token" }),
      "invalid_input",
    );
    await expectBootstrapError(
      revokeBootstrapToken(
        null as unknown as Parameters<typeof revokeBootstrapToken>[0],
      ),
      "invalid_input",
    );
  });

  test("maps revoke database errors", async () => {
    const issued = await issueBootstrapToken({ machineId: MACHINE_ID });
    forcedError = {
      table: "machine_tokens",
      error: { message: "connection failed", code: "08006" },
    };

    await expectBootstrapError(
      revokeBootstrapToken({ tokenId: issued.id }),
      "database_error",
    );
    expect(requireToken().revoked_at).toBeNull();
  });
});
