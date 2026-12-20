import {
  DEFAULT_CLOCK_TOLERANCE_SECONDS,
  GithubOidcError,
  verifyGithubOidcToken,
} from "@/lib/oidc/github-oidc";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import {
  generateBootstrapToken,
  hashBootstrapToken,
} from "@/lib/tokens/bootstrap-token";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 1024;
const AUTHORIZATION_PATTERN =
  /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;
const NO_STORE_HEADERS = { "cache-control": "no-store" };

function jsonResponse(body: Record<string, string>, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE_HEADERS });
}

function unauthorized(): Response {
  return jsonResponse({ error: "unauthorized" }, 401);
}

function payloadTooLarge(): Response {
  return jsonResponse({ error: "payload_too_large" }, 413);
}

function serverError(): Response {
  return jsonResponse({ error: "internal_error" }, 500);
}

function readBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");

  if (header === null) {
    return null;
  }

  const match = AUTHORIZATION_PATTERN.exec(header);
  const token = match?.[1];

  return typeof token === "string" && token.length > 0 ? token : null;
}

async function readBodyWithinLimit(
  request: Request,
): Promise<"ok" | "too_large" | "unreadable"> {
  const lengthHeader = request.headers.get("content-length");

  if (lengthHeader !== null) {
    const length = Number(lengthHeader);

    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
      return "too_large";
    }
  }

  const body = request.body;

  if (body === null) {
    return "ok";
  }

  const reader = body.getReader();
  let total = 0;

  try {
    while (true) {
      const chunk = await reader.read();

      if (chunk.done) {
        return "ok";
      }

      total += chunk.value.byteLength;

      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return "too_large";
      }
    }
  } catch {
    return "unreadable";
  }
}

function logIssuanceFailure(code: string | null): void {
  console.error("Bootstrap token issuance failed", code ?? "unknown");
}

export async function POST(request: Request): Promise<Response> {
  const token = readBearerToken(request);

  if (token === null) {
    return unauthorized();
  }

  const bodyStatus = await readBodyWithinLimit(request);

  if (bodyStatus === "too_large") {
    return payloadTooLarge();
  }

  if (bodyStatus === "unreadable") {
    logIssuanceFailure("body_unreadable");
    return serverError();
  }

  let claims: Awaited<ReturnType<typeof verifyGithubOidcToken>>;

  try {
    claims = await verifyGithubOidcToken(token);
  } catch (error) {
    if (
      error instanceof GithubOidcError &&
      error.code === "jwks_fetch_failed"
    ) {
      logIssuanceFailure(error.code);
      return serverError();
    }

    if (!(error instanceof GithubOidcError)) {
      logIssuanceFailure("verification_failed");
      return serverError();
    }

    return unauthorized();
  }

  const bootstrapToken = generateBootstrapToken();
  const tokenHash = hashBootstrapToken(bootstrapToken);

  let data: unknown;
  let error: { code?: string | null } | null;

  try {
    const client = createServiceRoleClient();
    const result = await client.rpc("issue_bootstrap_token", {
      p_jti: claims.jti,
      p_jti_expires_at: new Date(
        (claims.exp + DEFAULT_CLOCK_TOLERANCE_SECONDS) * 1000,
      ).toISOString(),
      p_repository: claims.repository,
      p_workflow_ref: claims.workflow_ref,
      p_token_hash: tokenHash,
    });
    data = result.data;
    error = result.error;
  } catch {
    logIssuanceFailure("rpc_threw");
    return serverError();
  }

  if (error !== null) {
    const code = typeof error.code === "string" ? error.code : null;

    if (code === "23505" || code === "P0002" || code === "22023") {
      return unauthorized();
    }

    logIssuanceFailure(code);
    return serverError();
  }

  if (typeof data !== "string" || data.length === 0) {
    logIssuanceFailure("invalid_rpc_data");
    return serverError();
  }

  return jsonResponse({ token: bootstrapToken, expires_at: data }, 200);
}
