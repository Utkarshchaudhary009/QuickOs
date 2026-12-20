import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  test,
} from "bun:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  exportJWK,
  generateKeyPair,
  type JWK,
  type JWTPayload,
  SignJWT,
} from "jose";

mock.module("server-only", () => ({}));

const { POST } = await import("./route");
const {
  DEFAULT_OIDC_AUDIENCE,
  GITHUB_OIDC_ISSUER,
  GITHUB_OIDC_JWKS_URL,
  clearGithubOidcJwksCache,
} = await import("@/lib/oidc/github-oidc");

const RUN = process.env.RUN_LOCAL_DB_TESTS === "1";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const AUDIENCE = process.env.QUICKOS_OIDC_AUDIENCE ?? DEFAULT_OIDC_AUDIENCE;
const KID = "bootstrap-integration-key";
const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ownerId = `itest-bootstrap-${suffix}`;

let admin: SupabaseClient | null = null;
let privateKey: CryptoKey;
let publicJwk: JWK;
let originalFetch: typeof globalThis.fetch;
let fetchCalls = 0;
let rpcCalls = 0;
let fixtureCounter = 0;
let jtiCounter = 0;

function getAdmin(): SupabaseClient {
  if (!admin) {
    throw new Error("admin client not initialized");
  }
  return admin;
}

async function mockFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  if (url === GITHUB_OIDC_JWKS_URL) {
    fetchCalls += 1;
    return new Response(JSON.stringify({ keys: [publicJwk] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }

  if (url.includes("/rest/v1/rpc/issue_bootstrap_token")) {
    rpcCalls += 1;
  }

  return originalFetch(input, init);
}

function nextJti(): string {
  jtiCounter += 1;
  return `${suffix}-jti-${jtiCounter}`;
}

type Fixture = {
  repository: string;
  workflowRef: string;
  machineId: string;
};

function makeKey(label: string): { repository: string; workflowRef: string } {
  fixtureCounter += 1;
  const repository = `octo/${label}-${suffix}-${fixtureCounter}`;
  return {
    repository,
    workflowRef: `${repository}/.github/workflows/bootstrap.yml@refs/heads/main`,
  };
}

async function insertMachine(
  key: { repository: string; workflowRef: string },
  options: { state?: string; revokedAt?: string } = {},
): Promise<string> {
  fixtureCounter += 1;
  const { data, error } = await getAdmin()
    .from("machines")
    .insert({
      owner_id: ownerId,
      name: `machine-${fixtureCounter}`,
      repo_full_name: key.repository,
      workflow_ref: key.workflowRef,
      state: options.state ?? "running",
      revoked_at: options.revokedAt ?? null,
    })
    .select("id")
    .single();

  expect(error).toBeNull();
  return (data as { id: string }).id;
}

async function bindMachine(
  label: string,
  options: { state?: string; revokedAt?: string } = {},
): Promise<Fixture> {
  const key = makeKey(label);
  const machineId = await insertMachine(key, options);
  return { ...key, machineId };
}

type SignOptions = {
  jti?: string;
  aud?: string;
  exp?: number;
  iat?: number;
  nbf?: number;
  repository?: string;
  workflowRef?: string;
  sub?: string;
  repositoryOwnerId?: string;
  repositoryId?: string;
};

async function signToken(
  key: { repository: string; workflowRef: string },
  options: SignOptions = {},
): Promise<{ token: string; jti: string }> {
  const now = Math.floor(Date.now() / 1000);
  const repository = options.repository ?? key.repository;
  const workflowRef = options.workflowRef ?? key.workflowRef;
  const jti = options.jti ?? nextJti();
  const claims: JWTPayload = {
    iss: GITHUB_OIDC_ISSUER,
    aud: options.aud ?? AUDIENCE,
    sub: options.sub ?? `repo:${repository}:ref:refs/heads/main`,
    repository,
    workflow_ref: workflowRef,
    jti,
    iat: options.iat ?? now,
    nbf: options.nbf ?? options.iat ?? now,
    exp: options.exp ?? now + 300,
    ...(options.repositoryOwnerId !== undefined
      ? { repository_owner_id: options.repositoryOwnerId }
      : {}),
    ...(options.repositoryId !== undefined
      ? { repository_id: options.repositoryId }
      : {}),
  };
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: KID })
    .sign(privateKey);
  return { token, jti };
}

function makeRequest(
  options: { authorization?: string | string[]; body?: string } = {},
): Request {
  const headers = new Headers();

  if (options.authorization !== undefined) {
    const values = Array.isArray(options.authorization)
      ? options.authorization
      : [options.authorization];
    for (const value of values) {
      headers.append("authorization", value);
    }
  }

  return new Request("http://localhost/api/bootstrap", {
    method: "POST",
    headers,
    body: options.body ?? "",
  });
}

function postToken(token: string, body = ""): Promise<Response> {
  return POST(makeRequest({ authorization: `Bearer ${token}`, body }));
}

async function countReplays(jti: string): Promise<number> {
  const { data, error } = await getAdmin()
    .from("oidc_replays")
    .select("jti")
    .eq("jti", jti);
  expect(error).toBeNull();
  return (data ?? []).length;
}

type TokenRow = {
  token_hash: string;
  issued_at: string;
  expires_at: string;
};

async function tokenRows(machineId: string): Promise<TokenRow[]> {
  const { data, error } = await getAdmin()
    .from("machine_tokens")
    .select("token_hash, issued_at, expires_at")
    .eq("machine_id", machineId);
  expect(error).toBeNull();
  return (data ?? []) as TokenRow[];
}

async function tokenHashes(machineId: string): Promise<string[]> {
  return (await tokenRows(machineId)).map((row) => row.token_hash);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

beforeEach(() => {
  clearGithubOidcJwksCache();
  fetchCalls = 0;
  rpcCalls = 0;
});

describe.skipIf(!RUN)("bootstrap route G2 matrix", () => {
  beforeAll(async () => {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      throw new Error(
        "RUN_LOCAL_DB_TESTS requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
      );
    }

    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { error } = await getAdmin()
      .from("profiles")
      .insert({ clerk_user_id: ownerId });
    expect(error).toBeNull();

    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    publicJwk = {
      ...(await exportJWK(pair.publicKey)),
      kid: KID,
      alg: "RS256",
      use: "sig",
    };

    originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch as unknown as typeof fetch;
  });

  afterAll(async () => {
    if (originalFetch) {
      globalThis.fetch = originalFetch;
    }

    if (!admin) {
      return;
    }

    await admin.from("machines").delete().eq("owner_id", ownerId);
    await admin.from("profiles").delete().eq("clerk_user_id", ownerId);
  });

  test.each([
    ["missing authorization", undefined],
    ["malformed scheme", "Basic abc"],
    ["wrong scheme casing pattern", "B3arer abc"],
    ["extra bearer parts", "Bearer a.b.c extra"],
  ])(
    "rejects %s with 401 and no verification",
    async (_label, authorization) => {
      const response = await POST(makeRequest({ authorization }));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(fetchCalls).toBe(0);
      expect(rpcCalls).toBe(0);
    },
  );

  test("rejects multiple authorization headers with 401", async () => {
    const fixture = await bindMachine("multiple-auth");
    const { token } = await signToken(fixture);
    const response = await POST(
      makeRequest({
        authorization: [`Bearer ${token}`, `Bearer ${token}`],
      }),
    );
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(0);
    expect(rpcCalls).toBe(0);
  });

  test.each([
    ["malformed bearer token", "Bearer not-a-jwt"],
    ["three-part malformed bearer token", "Bearer a.b.c"],
  ])("rejects %s with 401", async (_label, authorization) => {
    const response = await POST(makeRequest({ authorization }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(fetchCalls).toBe(0);
    expect(rpcCalls).toBe(0);
  });

  test("rejects oversized body with 413 before verification", async () => {
    const fixture = await bindMachine("oversized");
    const { token, jti } = await signToken(fixture);
    const response = await postToken(token, "x".repeat(1025));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "payload_too_large" });
    expect(fetchCalls).toBe(0);
    expect(rpcCalls).toBe(0);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(fixture.machineId)).toEqual([]);
  });

  test("rejects expired token with 401", async () => {
    const fixture = await bindMachine("expired");
    const now = Math.floor(Date.now() / 1000);
    const { token, jti } = await signToken(fixture, {
      iat: now - 600,
      nbf: now - 600,
      exp: now - 120,
    });
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(0);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(fixture.machineId)).toEqual([]);
  });

  test("rejects wrong audience with 401", async () => {
    const fixture = await bindMachine("wrong-aud");
    const { token, jti } = await signToken(fixture, {
      aud: "some-other-audience",
    });
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(0);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(fixture.machineId)).toEqual([]);
  });

  test("rejects wrong repository with 401", async () => {
    const fixture = await bindMachine("wrong-repo");
    const other = makeKey("wrong-repo-token");
    const { token, jti } = await signToken(fixture, {
      repository: other.repository,
    });
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(fixture.machineId)).toEqual([]);
  });

  test("rejects wrong workflow_ref with 401", async () => {
    const fixture = await bindMachine("wrong-workflow");
    const other = makeKey("wrong-workflow-token");
    const { token, jti } = await signToken(fixture, {
      workflowRef: other.workflowRef,
    });
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(fixture.machineId)).toEqual([]);
  });

  test("rejects zero matching machines with 401", async () => {
    const key = makeKey("zero-machines");
    const { token, jti } = await signToken(key);
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    expect(await countReplays(jti)).toBe(0);
  });

  test("rejects multiple matching machines with 401", async () => {
    const key = makeKey("multiple-machines");
    const first = await insertMachine(key);
    const second = await insertMachine(key);
    const { token, jti } = await signToken(key);
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(first)).toEqual([]);
    expect(await tokenHashes(second)).toEqual([]);
  });

  test("rejects a revoked matching machine with 401", async () => {
    const fixture = await bindMachine("revoked", {
      state: "revoked",
      revokedAt: new Date().toISOString(),
    });
    const { token, jti } = await signToken(fixture);
    const response = await postToken(token);
    expect(response.status).toBe(401);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    expect(await countReplays(jti)).toBe(0);
    expect(await tokenHashes(fixture.machineId)).toEqual([]);
  });

  test("rejects sequential replay with 401 and one token row", async () => {
    const fixture = await bindMachine("replay");
    const { token, jti } = await signToken(fixture);
    const first = await postToken(token);
    const firstBody = (await first.json()) as { token: string };
    const second = await postToken(token);

    expect(first.status).toBe(200);
    expect(second.status).toBe(401);
    expect(await second.json()).toEqual({ error: "unauthorized" });
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(2);
    expect(await countReplays(jti)).toBe(1);
    expect(await tokenHashes(fixture.machineId)).toEqual([
      await sha256(firstBody.token),
    ]);
  });

  test("issues one token for a valid request", async () => {
    const fixture = await bindMachine("valid");
    const { token, jti } = await signToken(fixture);
    const response = await postToken(token);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as {
      token: string;
      expires_at: string;
    };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    const rows = await tokenRows(fixture.machineId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(await sha256(body.token));
    expect(Date.parse(rows[0]?.issued_at ?? "")).not.toBeNaN();
    expect(
      Date.parse(rows[0]?.expires_at ?? "") -
        Date.parse(rows[0]?.issued_at ?? ""),
    ).toBe(5 * 60 * 1000);
    expect(Date.parse(body.expires_at)).toBe(
      Date.parse(rows[0]?.expires_at ?? ""),
    );
    expect(await countReplays(jti)).toBe(1);
  });

  test("issues a token for a valid request with an immutable subject", async () => {
    const fixture = await bindMachine("immutable-subject");
    const [owner, name] = fixture.repository.split("/");
    const immutableSub = `repo:${owner}@112180893/${name}@1504048891:ref:refs/heads/main`;
    const { token, jti } = await signToken(fixture, {
      sub: immutableSub,
      repositoryOwnerId: "112180893",
      repositoryId: "1504048891",
    });
    const response = await postToken(token);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { token: string };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fetchCalls).toBe(1);
    expect(rpcCalls).toBe(1);
    expect(await countReplays(jti)).toBe(1);
    expect(await tokenHashes(fixture.machineId)).toEqual([
      await sha256(body.token),
    ]);
  });

  test("issues exactly one token for 10 concurrent requests with the same jti", async () => {
    const fixture = await bindMachine("concurrent");
    const { token, jti } = await signToken(fixture);
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => postToken(token)),
    );
    const statuses = responses.map((response) => response.status).sort();
    const successes = responses.filter((response) => response.status === 200);

    expect(statuses).toEqual([
      200, 401, 401, 401, 401, 401, 401, 401, 401, 401,
    ]);
    expect(successes).toHaveLength(1);
    expect(rpcCalls).toBe(10);
    const successBody = (await successes[0]?.json()) as { token: string };
    expect(await countReplays(jti)).toBe(1);
    expect(await tokenHashes(fixture.machineId)).toEqual([
      await sha256(successBody.token),
    ]);
  });
});
