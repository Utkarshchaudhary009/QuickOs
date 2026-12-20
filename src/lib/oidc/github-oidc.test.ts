import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import {
  exportJWK,
  generateKeyPair,
  type JWK,
  type JWTPayload,
  SignJWT,
} from "jose";
import type {
  GithubOidcClaims,
  GithubOidcErrorCode,
  VerifyGithubOidcTokenOptions,
} from "./github-oidc";

mock.module("server-only", () => ({}));

const {
  DEFAULT_JWKS_REFRESH_COOLDOWN_MS,
  DEFAULT_JWKS_TTL_MS,
  DEFAULT_OIDC_AUDIENCE,
  GithubOidcError,
  clearGithubOidcJwksCache,
  verifyGithubOidcToken,
} = await import("./github-oidc");

const ISSUER = "https://token.actions.githubusercontent.com";
const JWKS_URL = "https://example.test/.well-known/jwks";
const AUDIENCE = "quickos-bootstrap";
const KID = "test-key-1";
const ROTATED_KID = "test-key-2";
const NOW_MS = Date.parse("2026-12-20T12:00:00.000Z");
const NOW = Math.floor(NOW_MS / 1000);
const REPOSITORY = "octo/quickos";
const OWNER_ID = "112180893";
const REPOSITORY_ID = "1504048891";
const WORKFLOW_REF =
  "octo/quickos/.github/workflows/bootstrap.yml@refs/heads/main";
const SUB = `repo:${REPOSITORY}:ref:refs/heads/main`;
const IMMUTABLE_SUB = `repo:octo@${OWNER_ID}/quickos@${REPOSITORY_ID}:ref:refs/heads/main`;

type FetchMode = "ok" | "http_error" | "network_error" | "invalid_json";

type FetchCall = {
  url: string;
  init: RequestInit | undefined;
};

type SignOptions = {
  key?: CryptoKey;
  kid?: string;
  alg?: "RS256" | "HS256";
  secret?: Uint8Array;
};

let privateKey: CryptoKey;
let publicJwk: JWK;
let otherPrivateKey: CryptoKey;
let rotatedPrivateKey: CryptoKey;
let rotatedJwk: JWK;
let fetchCalls: FetchCall[] = [];
let fetchMode: FetchMode = "ok";
let currentJwks: { keys: JWK[] } = { keys: [] };
let delayedFetchGate: Promise<void> | null = null;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  publicJwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: KID,
    alg: "RS256",
    use: "sig",
  };

  const otherPair = await generateKeyPair("RS256");
  otherPrivateKey = otherPair.privateKey;

  const rotatedPair = await generateKeyPair("RS256");
  rotatedPrivateKey = rotatedPair.privateKey;
  rotatedJwk = {
    ...(await exportJWK(rotatedPair.publicKey)),
    kid: ROTATED_KID,
    alg: "RS256",
    use: "sig",
  };
});

beforeEach(() => {
  clearGithubOidcJwksCache();
  fetchCalls = [];
  fetchMode = "ok";
  currentJwks = { keys: [publicJwk] };
  delayedFetchGate = null;
});

async function mockFetch(
  input: string | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = typeof input === "string" ? input : input.toString();
  fetchCalls.push({ url, init });

  if (delayedFetchGate !== null) {
    const gate = delayedFetchGate;
    delayedFetchGate = null;
    await gate;
  }

  if (fetchMode === "network_error") {
    return Promise.reject(new Error("network unavailable"));
  }

  if (fetchMode === "http_error") {
    return Promise.resolve(
      new Response("unavailable", { status: 503, statusText: "Unavailable" }),
    );
  }

  if (fetchMode === "invalid_json") {
    return Promise.resolve(
      new Response("not-json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  }

  return Promise.resolve(
    new Response(JSON.stringify(currentJwks), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
}

async function signToken(
  overrides: Record<string, unknown> = {},
  options: SignOptions = {},
): Promise<string> {
  const claims: Record<string, unknown> = {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: SUB,
    repository: REPOSITORY,
    workflow_ref: WORKFLOW_REF,
    jti: "jti-1",
    iat: NOW,
    nbf: NOW,
    exp: NOW + 300,
    ...overrides,
  };
  const jwt = new SignJWT(claims as JWTPayload).setProtectedHeader({
    alg: options.alg ?? "RS256",
    kid: options.kid ?? KID,
  });

  if (options.alg === "HS256") {
    return jwt.sign(
      options.secret ??
        new TextEncoder().encode("quickos-test-secret-32-bytes-long"),
    );
  }

  return jwt.sign(options.key ?? privateKey);
}

function verify(
  token: string,
  options: Partial<VerifyGithubOidcTokenOptions> = {},
): Promise<GithubOidcClaims> {
  return verifyGithubOidcToken(token, {
    audience: AUDIENCE,
    now: NOW_MS,
    jwksUrl: JWKS_URL,
    fetch: mockFetch,
    ...options,
  });
}

function serializeErrorDetails(error: unknown): string {
  const parts: string[] = [];
  const seen = new WeakSet<object>();

  const visit = (value: unknown, depth: number): void => {
    if (depth > 10) {
      return;
    }

    if (typeof value === "string") {
      parts.push(value);
      return;
    }

    if (value === null || typeof value !== "object") {
      return;
    }

    if (seen.has(value)) {
      return;
    }
    seen.add(value);

    for (const key of Reflect.ownKeys(value)) {
      parts.push(String(key));
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) {
        continue;
      }
      if ("value" in descriptor) {
        visit(descriptor.value, depth + 1);
      } else if (descriptor.get) {
        try {
          visit(descriptor.get.call(value), depth + 1);
        } catch {
          parts.push("<getter threw>");
        }
      }
    }
  };

  visit(error, 0);
  return parts.join("\n");
}

async function expectOidcError(
  promise: Promise<unknown>,
  code: GithubOidcErrorCode,
  token?: string,
): Promise<void> {
  let caught: unknown;

  try {
    await promise;
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(GithubOidcError);
  const oidcError = caught as InstanceType<typeof GithubOidcError>;
  expect(oidcError.code).toBe(code);

  if (token !== undefined && token.length > 0) {
    expect(oidcError.message).not.toContain(token);
    expect(serializeErrorDetails(oidcError)).not.toContain(token);
  }
}

describe("verifyGithubOidcToken success", () => {
  test("returns typed claims for a valid GitHub Actions token", async () => {
    const token = await signToken();

    const claims = await verify(token);

    expect(claims).toEqual({
      jti: "jti-1",
      repository: REPOSITORY,
      workflow_ref: WORKFLOW_REF,
      sub: SUB,
      exp: NOW + 300,
      iat: NOW,
      nbf: NOW,
    });
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0]?.url).toBe(JWKS_URL);
  });

  test("accepts an audience array containing the expected audience", async () => {
    const token = await signToken({ aud: [AUDIENCE, "other-audience"] });

    const claims = await verify(token);

    expect(claims.repository).toBe(REPOSITORY);
  });

  test("accepts an immutable subject matching the repository claims", async () => {
    const token = await signToken({
      sub: IMMUTABLE_SUB,
      repository_owner_id: OWNER_ID,
      repository_id: REPOSITORY_ID,
    });

    const claims = await verify(token);

    expect(claims).toMatchObject({
      repository: REPOSITORY,
      sub: IMMUTABLE_SUB,
    });
  });

  test("accepts numeric repository identifiers in an immutable subject", async () => {
    const token = await signToken({
      sub: IMMUTABLE_SUB,
      repository_owner_id: Number(OWNER_ID),
      repository_id: Number(REPOSITORY_ID),
    });

    expect(await verify(token)).toMatchObject({ sub: IMMUTABLE_SUB });
  });

  test("exact-matches expected repository and workflow", async () => {
    const token = await signToken();

    const claims = await verify(token, {
      repository: REPOSITORY,
      workflowRef: WORKFLOW_REF,
    });

    expect(claims.repository).toBe(REPOSITORY);
    expect(claims.workflow_ref).toBe(WORKFLOW_REF);
  });

  test("uses the configured audience and environment default", async () => {
    const original = process.env.QUICKOS_OIDC_AUDIENCE;
    const token = await signToken({ aud: "env-audience" });
    const defaultToken = await signToken({ aud: DEFAULT_OIDC_AUDIENCE });

    try {
      process.env.QUICKOS_OIDC_AUDIENCE = "env-audience";
      expect(
        await verifyGithubOidcToken(token, {
          now: NOW_MS,
          jwksUrl: JWKS_URL,
          fetch: mockFetch,
        }),
      ).toMatchObject({ repository: REPOSITORY });

      delete process.env.QUICKOS_OIDC_AUDIENCE;
      expect(
        await verifyGithubOidcToken(defaultToken, {
          now: NOW_MS,
          jwksUrl: JWKS_URL,
          fetch: mockFetch,
        }),
      ).toMatchObject({ repository: REPOSITORY });
    } finally {
      if (original === undefined) {
        delete process.env.QUICKOS_OIDC_AUDIENCE;
      } else {
        process.env.QUICKOS_OIDC_AUDIENCE = original;
      }
    }
  });
});

describe("verifyGithubOidcToken time checks", () => {
  test("accepts a token within the expiry leeway and rejects past it", async () => {
    const withinLeeway = await signToken({ exp: NOW - 29, nbf: NOW - 60 });
    const atLeewayBoundary = await signToken({
      exp: NOW - 30,
      nbf: NOW - 60,
    });

    expect(await verify(withinLeeway)).toMatchObject({ exp: NOW - 29 });
    await expectOidcError(
      verify(atLeewayBoundary),
      "expired",
      atLeewayBoundary,
    );
  });

  test("accepts nbf within the leeway and rejects future nbf", async () => {
    const withinLeeway = await signToken({ nbf: NOW + 30 });
    const future = await signToken({ nbf: NOW + 31 });

    expect(await verify(withinLeeway)).toMatchObject({ nbf: NOW + 30 });
    await expectOidcError(verify(future), "not_yet_valid", future);
  });

  test("accepts iat within the leeway and rejects future iat", async () => {
    const withinLeeway = await signToken({ iat: NOW + 30 });
    const future = await signToken({ iat: NOW + 31 });

    expect(await verify(withinLeeway)).toMatchObject({ iat: NOW + 30 });
    await expectOidcError(verify(future), "future_iat", future);
  });

  test("uses the supplied clock instead of wall time", async () => {
    const token = await signToken({ exp: NOW + 10, nbf: NOW - 10 });

    expect(await verify(token, { now: NOW_MS })).toMatchObject({
      exp: NOW + 10,
    });
    await expectOidcError(
      verify(token, { now: NOW_MS + 60_000 }),
      "expired",
      token,
    );
  });
});

describe("verifyGithubOidcToken claim checks", () => {
  test("rejects a wrong issuer", async () => {
    const token = await signToken({ iss: "https://issuer.example" });

    await expectOidcError(verify(token), "wrong_issuer", token);
  });

  test("rejects a wrong audience", async () => {
    const token = await signToken({ aud: "other-audience" });

    await expectOidcError(verify(token), "wrong_audience", token);
  });

  test("rejects a repository that does not match the expected value", async () => {
    const token = await signToken({ repository: "other/repo" });

    await expectOidcError(
      verify(token, { repository: REPOSITORY }),
      "wrong_repository",
      token,
    );
  });

  test("rejects a workflow that does not match the expected value", async () => {
    const token = await signToken({
      workflow_ref: "octo/quickos/.github/workflows/other.yml@refs/heads/main",
    });

    await expectOidcError(
      verify(token, { workflowRef: WORKFLOW_REF }),
      "wrong_workflow",
      token,
    );
  });

  test("rejects a subject that does not match its repository", async () => {
    const token = await signToken({
      sub: "repo:other/repo:ref:refs/heads/main",
    });

    await expectOidcError(verify(token), "wrong_subject", token);
  });

  test("rejects an immutable subject with mismatched repository identifiers", async () => {
    const wrongOwner = await signToken({
      sub: `repo:octo@111/quickos@${REPOSITORY_ID}:ref:refs/heads/main`,
      repository_owner_id: OWNER_ID,
      repository_id: REPOSITORY_ID,
    });
    const wrongRepository = await signToken({
      sub: `repo:octo@${OWNER_ID}/quickos@222:ref:refs/heads/main`,
      repository_owner_id: OWNER_ID,
      repository_id: REPOSITORY_ID,
    });
    const wrongName = await signToken({
      sub: `repo:other@${OWNER_ID}/quickos@${REPOSITORY_ID}:ref:refs/heads/main`,
      repository_owner_id: OWNER_ID,
      repository_id: REPOSITORY_ID,
    });

    await expectOidcError(verify(wrongOwner), "wrong_subject", wrongOwner);
    await expectOidcError(
      verify(wrongRepository),
      "wrong_subject",
      wrongRepository,
    );
    await expectOidcError(verify(wrongName), "wrong_subject", wrongName);
  });

  test("rejects an immutable subject without repository identifier claims", async () => {
    const missingOwnerId = await signToken({
      sub: IMMUTABLE_SUB,
      repository_id: REPOSITORY_ID,
    });
    const missingRepositoryId = await signToken({
      sub: IMMUTABLE_SUB,
      repository_owner_id: OWNER_ID,
    });

    await expectOidcError(
      verify(missingOwnerId),
      "wrong_subject",
      missingOwnerId,
    );
    await expectOidcError(
      verify(missingRepositoryId),
      "wrong_subject",
      missingRepositoryId,
    );
  });

  test("rejects malformed repository identifier claims in an immutable subject", async () => {
    const malformedOwnerId = await signToken({
      sub: IMMUTABLE_SUB,
      repository_owner_id: "owner-123",
      repository_id: REPOSITORY_ID,
    });
    const malformedRepositoryId = await signToken({
      sub: IMMUTABLE_SUB,
      repository_owner_id: OWNER_ID,
      repository_id: "repo-123",
    });

    await expectOidcError(
      verify(malformedOwnerId),
      "invalid_claims",
      malformedOwnerId,
    );
    await expectOidcError(
      verify(malformedRepositoryId),
      "invalid_claims",
      malformedRepositoryId,
    );
  });

  test("rejects missing required claims", async () => {
    for (const claim of [
      "jti",
      "repository",
      "workflow_ref",
      "sub",
      "exp",
      "iat",
    ]) {
      const token = await signToken({ [claim]: undefined });
      await expectOidcError(verify(token), "missing_claims", token);
    }
  });

  test("rejects malformed required claims", async () => {
    const numericJti = await signToken({ jti: 42 });
    const emptyRepository = await signToken({ repository: "" });
    const stringExpiry = await signToken({ exp: "soon" });
    const stringNbf = await signToken({ nbf: "later" });

    await expectOidcError(verify(numericJti), "invalid_claims", numericJti);
    await expectOidcError(
      verify(emptyRepository),
      "invalid_claims",
      emptyRepository,
    );
    await expectOidcError(verify(stringExpiry), "invalid_claims", stringExpiry);
    await expectOidcError(verify(stringNbf), "invalid_claims", stringNbf);
  });
});

describe("verifyGithubOidcToken signature and key handling", () => {
  test("rejects a token signed by a different key", async () => {
    const token = await signToken({}, { key: otherPrivateKey });

    await expectOidcError(verify(token), "bad_signature", token);
  });

  test("rejects malformed tokens before fetching keys", async () => {
    for (const token of ["", "not-a-jwt", "a.b.c"]) {
      await expectOidcError(verify(token), "malformed_token", token);
    }

    expect(fetchCalls).toHaveLength(0);
  });

  test("rejects non-RS256 tokens before fetching keys", async () => {
    const token = await signToken({}, { alg: "HS256" });

    await expectOidcError(verify(token), "unsupported_algorithm", token);
    expect(fetchCalls).toHaveLength(0);
  });

  test("refetches the JWKS once for an unknown kid and throttles repeats", async () => {
    const valid = await signToken();
    const unknownKid = await signToken({}, { kid: "missing-kid" });

    expect(await verify(valid)).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(1);

    await expectOidcError(verify(unknownKid), "unknown_key", unknownKid);
    expect(fetchCalls).toHaveLength(2);

    await expectOidcError(verify(unknownKid), "unknown_key", unknownKid);
    expect(fetchCalls).toHaveLength(2);

    const afterCooldown = NOW_MS + DEFAULT_JWKS_REFRESH_COOLDOWN_MS;
    await expectOidcError(
      verify(unknownKid, { now: afterCooldown }),
      "unknown_key",
      unknownKid,
    );
    expect(fetchCalls).toHaveLength(3);

    await expectOidcError(
      verify(unknownKid, { now: afterCooldown }),
      "unknown_key",
      unknownKid,
    );
    expect(fetchCalls).toHaveLength(3);
  });

  test("retries a failed unknown-kid refresh without starting the cooldown", async () => {
    const valid = await signToken();
    const unknownKid = await signToken({}, { kid: "missing-kid" });

    expect(await verify(valid)).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(1);

    fetchMode = "network_error";
    await expectOidcError(verify(unknownKid), "jwks_fetch_failed", unknownKid);
    expect(fetchCalls).toHaveLength(2);

    fetchMode = "ok";
    await expectOidcError(verify(unknownKid), "unknown_key", unknownKid);
    expect(fetchCalls).toHaveLength(3);
  });

  test("coalesces concurrent unknown-kid refreshes into one JWKS fetch", async () => {
    const valid = await signToken();
    expect(await verify(valid)).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(1);

    const unknownA = await signToken({ jti: "jti-a" }, { kid: "missing-a" });
    const unknownB = await signToken({ jti: "jti-b" }, { kid: "missing-b" });
    let release: () => void = () => {};
    delayedFetchGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const pendingA = verify(unknownA);
    const pendingB = verify(unknownB);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchCalls).toHaveLength(2);
    release();

    await expectOidcError(pendingA, "unknown_key", unknownA);
    await expectOidcError(pendingB, "unknown_key", unknownB);
    expect(fetchCalls).toHaveLength(2);
  });

  test("picks up a rotated key after refetching on an unknown kid", async () => {
    const valid = await signToken();
    expect(await verify(valid)).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(1);

    currentJwks = { keys: [rotatedJwk] };
    const rotated = await signToken(
      { jti: "jti-rotated" },
      { key: rotatedPrivateKey, kid: ROTATED_KID },
    );

    expect(await verify(rotated)).toMatchObject({ jti: "jti-rotated" });
    expect(fetchCalls).toHaveLength(2);
  });
});

describe("verifyGithubOidcToken JWKS caching", () => {
  test("reuses the JWKS within the TTL and refreshes after it", async () => {
    const token = await signToken({ exp: NOW + 3600, iat: NOW, nbf: NOW });

    await verify(token, { now: NOW_MS });
    expect(fetchCalls).toHaveLength(1);

    await verify(token, { now: NOW_MS + DEFAULT_JWKS_TTL_MS - 1 });
    expect(fetchCalls).toHaveLength(1);

    await verify(token, { now: NOW_MS + DEFAULT_JWKS_TTL_MS });
    expect(fetchCalls).toHaveLength(2);
  });

  test("reports JWKS fetch failures", async () => {
    const token = await signToken();

    fetchMode = "network_error";
    await expectOidcError(verify(token), "jwks_fetch_failed", token);

    fetchMode = "http_error";
    await expectOidcError(verify(token), "jwks_fetch_failed", token);

    fetchMode = "invalid_json";
    await expectOidcError(verify(token), "jwks_fetch_failed", token);
  });

  test("does not record cooldown for a refresh invalidated by clearing", async () => {
    const valid = await signToken();
    const unknownKid = await signToken({}, { kid: "missing-kid" });

    expect(await verify(valid)).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(1);

    let release: () => void = () => {};
    delayedFetchGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const pending = verify(unknownKid);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchCalls).toHaveLength(2);

    clearGithubOidcJwksCache();
    release();

    await expectOidcError(pending, "unknown_key", unknownKid);
    expect(fetchCalls).toHaveLength(2);

    await expectOidcError(verify(unknownKid), "unknown_key", unknownKid);
    expect(fetchCalls).toHaveLength(4);
  });

  test("does not cache a fetch invalidated by clearing during flight", async () => {
    const token = await signToken();
    let release: () => void = () => {};
    delayedFetchGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const pending = verify(token);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchCalls).toHaveLength(1);

    clearGithubOidcJwksCache();
    release();

    expect(await pending).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(1);

    expect(await verify(token)).toMatchObject({ repository: REPOSITORY });
    expect(fetchCalls).toHaveLength(2);
  });
});
