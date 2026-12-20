import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";

class FakeGithubOidcError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "GithubOidcError";
    this.code = code;
  }
}

const VALID_JWT = "header.payload.signature";
const EXPIRES_AT = "2026-12-20T05:30:00.000+00:00";
const CLAIMS = {
  jti: "jti-1",
  repository: "octo/quickos",
  workflow_ref: "octo/quickos/.github/workflows/bootstrap.yml@refs/heads/main",
  sub: "repo:octo/quickos:ref:refs/heads/main",
  exp: 1790000000,
  iat: 1789999700,
  nbf: null,
};

type RpcError = { code?: string | null };
type RpcResult = { data: unknown; error: RpcError | null };

const verifyGithubOidcToken = mock(async (_token: string) => ({ ...CLAIMS }));
const rpc = mock(
  async (
    _functionName: string,
    _args: Record<string, unknown>,
  ): Promise<RpcResult> => ({ data: EXPIRES_AT, error: null }),
);
const errorLog = spyOn(console, "error").mockImplementation(() => {});
const log = spyOn(console, "log").mockImplementation(() => {});
const warn = spyOn(console, "warn").mockImplementation(() => {});

mock.module("server-only", () => ({}));
mock.module("@/lib/oidc/github-oidc", () => ({
  DEFAULT_CLOCK_TOLERANCE_SECONDS: 30,
  GithubOidcError: FakeGithubOidcError,
  verifyGithubOidcToken,
}));
mock.module("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({ rpc }),
}));

const { POST } = await import("./route");

function makeRequest(
  options: { authorization?: string | string[] | null; body?: string } = {},
): Request {
  const headers = new Headers();
  const authorization = options.authorization;

  if (authorization !== undefined && authorization !== null) {
    for (const value of Array.isArray(authorization)
      ? authorization
      : [authorization]) {
      headers.append("authorization", value);
    }
  }

  return new Request("http://localhost/api/bootstrap", {
    method: "POST",
    headers,
    body: options.body ?? "",
  });
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function expectNoSecretInLogs(secret: string): void {
  const calls = [
    ...errorLog.mock.calls,
    ...log.mock.calls,
    ...warn.mock.calls,
  ].flat();

  for (const entry of calls) {
    expect(Bun.inspect(entry ?? null)).not.toContain(secret);
  }
}

beforeEach(() => {
  verifyGithubOidcToken.mockClear();
  verifyGithubOidcToken.mockImplementation(async () => ({ ...CLAIMS }));
  rpc.mockClear();
  rpc.mockImplementation(async () => ({ data: EXPIRES_AT, error: null }));
  errorLog.mockClear();
  log.mockClear();
  warn.mockClear();
});

describe("POST /api/bootstrap", () => {
  test("issues a token for a valid OIDC request", async () => {
    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = (await response.json()) as {
      token: string;
      expires_at: string;
    };

    expect(body.expires_at).toBe(EXPIRES_AT);
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(verifyGithubOidcToken).toHaveBeenCalledWith(VALID_JWT);
    expect(rpc).toHaveBeenCalledTimes(1);

    const [functionName, args] = rpc.mock.calls[0] ?? [];
    expect(functionName).toBe("issue_bootstrap_token");
    expect(args).toEqual({
      p_jti: CLAIMS.jti,
      p_jti_expires_at: new Date((CLAIMS.exp + 30) * 1000).toISOString(),
      p_repository: CLAIMS.repository,
      p_workflow_ref: CLAIMS.workflow_ref,
      p_token_hash: hashToken(body.token),
    });
    expectNoSecretInLogs(VALID_JWT);
    expectNoSecretInLogs(body.token);
  });

  test("rejects a missing authorization header", async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(verifyGithubOidcToken).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  test.each([
    "bearer header.payload.signature",
    "BEARER header.payload.signature",
  ])("accepts case-insensitive bearer scheme: %s", async (authorization) => {
    const response = await POST(makeRequest({ authorization }));

    expect(response.status).toBe(200);
    expect(verifyGithubOidcToken).toHaveBeenCalledWith(
      "header.payload.signature",
    );
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  test.each([
    "Basic abc",
    "Bearer",
    "Bearer a.b",
    "Bearer a.b.c.d",
    "Bearer a.b.c extra",
    "Bearer  a.b.c",
  ])("rejects malformed authorization: %s", async (authorization) => {
    const response = await POST(makeRequest({ authorization }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(verifyGithubOidcToken).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects multiple authorization headers", async () => {
    const response = await POST(
      makeRequest({ authorization: ["Bearer a.b.c", "Bearer d.e.f"] }),
    );

    expect(response.status).toBe(401);
    expect(verifyGithubOidcToken).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  test("accepts a body of exactly one kibibyte", async () => {
    const response = await POST(
      makeRequest({
        authorization: `Bearer ${VALID_JWT}`,
        body: "x".repeat(1024),
      }),
    );

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  test("returns 500 when the request body stream fails", async () => {
    const body = new ReadableStream({
      pull(controller) {
        controller.error(new Error("stream failed"));
      },
    });
    const request = new Request("http://localhost/api/bootstrap", {
      method: "POST",
      headers: { authorization: `Bearer ${VALID_JWT}` },
      body,
      duplex: "half",
    } as RequestInit);

    const response = await POST(request);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
    expect(verifyGithubOidcToken).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith(
      "Bootstrap token issuance failed",
      "body_unreadable",
    );
    expectNoSecretInLogs(VALID_JWT);
  });

  test("rejects a streamed body larger than one kibibyte", async () => {
    const response = await POST(
      makeRequest({
        authorization: `Bearer ${VALID_JWT}`,
        body: "x".repeat(1025),
      }),
    );

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "payload_too_large" });
    expect(verifyGithubOidcToken).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects an oversized declared content-length", async () => {
    const headers = new Headers({
      authorization: `Bearer ${VALID_JWT}`,
      "content-length": "1025",
    });
    const request = new Request("http://localhost/api/bootstrap", {
      method: "POST",
      headers,
      body: "{}",
    });

    const response = await POST(request);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "payload_too_large" });
    expect(verifyGithubOidcToken).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  test.each([
    "expired",
    "wrong_audience",
    "wrong_repository",
    "wrong_workflow",
    "malformed_token",
    "bad_signature",
  ])("returns 401 when verification fails with %s", async (code) => {
    verifyGithubOidcToken.mockImplementation(async () => {
      throw new FakeGithubOidcError(code, "verification failed");
    });

    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(rpc).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
  });

  test("returns 500 when JWKS retrieval fails", async () => {
    verifyGithubOidcToken.mockImplementation(async () => {
      throw new FakeGithubOidcError("jwks_fetch_failed", "fetch failed");
    });

    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
    expect(rpc).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith(
      "Bootstrap token issuance failed",
      "jwks_fetch_failed",
    );
    expectNoSecretInLogs(VALID_JWT);
  });

  test("returns 500 when verification throws an unexpected error", async () => {
    verifyGithubOidcToken.mockImplementation(async () => {
      throw new Error("boom");
    });

    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith(
      "Bootstrap token issuance failed",
      "verification_failed",
    );
    expectNoSecretInLogs(VALID_JWT);
  });

  test.each(["23505", "P0002", "22023"])(
    "returns 401 when the database rejects with %s",
    async (code) => {
      rpc.mockImplementation(async () => ({
        data: null,
        error: { code },
      }));

      const response = await POST(
        makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
      );

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
      expect(errorLog).not.toHaveBeenCalled();
      expectNoSecretInLogs(VALID_JWT);
    },
  );

  test("returns 500 and logs the code for unexpected database errors", async () => {
    rpc.mockImplementation(async () => ({
      data: null,
      error: { code: "42501" },
    }));

    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
    expect(errorLog).toHaveBeenCalledWith(
      "Bootstrap token issuance failed",
      "42501",
    );
    expectNoSecretInLogs(VALID_JWT);
  });

  test("returns 500 when the database returns invalid data", async () => {
    rpc.mockImplementation(async () => ({ data: null, error: null }));

    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(500);
    expect(errorLog).toHaveBeenCalledWith(
      "Bootstrap token issuance failed",
      "invalid_rpc_data",
    );
    expectNoSecretInLogs(VALID_JWT);
  });

  test("returns 500 when the database call throws", async () => {
    rpc.mockImplementation(async () => {
      throw new Error("network down");
    });

    const response = await POST(
      makeRequest({ authorization: `Bearer ${VALID_JWT}` }),
    );

    expect(response.status).toBe(500);
    expect(errorLog).toHaveBeenCalledWith(
      "Bootstrap token issuance failed",
      "rpc_threw",
    );
    expectNoSecretInLogs(VALID_JWT);
  });
});
