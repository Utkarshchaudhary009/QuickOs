import "server-only";
import {
  compactVerify,
  decodeProtectedHeader,
  errors,
  importJWK,
  type JWK,
} from "jose";

export const GITHUB_OIDC_ISSUER = "https://token.actions.githubusercontent.com";
export const GITHUB_OIDC_JWKS_URL = `${GITHUB_OIDC_ISSUER}/.well-known/jwks`;
export const DEFAULT_OIDC_AUDIENCE = "quickos-bootstrap";
export const DEFAULT_CLOCK_TOLERANCE_SECONDS = 30;
export const DEFAULT_JWKS_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_JWKS_REFRESH_COOLDOWN_MS = 30 * 1000;

export type GithubOidcErrorCode =
  | "malformed_token"
  | "bad_signature"
  | "expired"
  | "not_yet_valid"
  | "future_iat"
  | "wrong_issuer"
  | "wrong_audience"
  | "wrong_repository"
  | "wrong_workflow"
  | "wrong_subject"
  | "unsupported_algorithm"
  | "unknown_key"
  | "jwks_fetch_failed"
  | "missing_claims"
  | "invalid_claims";

export class GithubOidcError extends Error {
  readonly code: GithubOidcErrorCode;

  constructor(
    code: GithubOidcErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "GithubOidcError";
    this.code = code;
  }
}

export type GithubOidcClaims = {
  jti: string;
  repository: string;
  workflow_ref: string;
  sub: string;
  exp: number;
  iat: number;
  nbf: number | null;
};

export type GithubOidcFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export type VerifyGithubOidcTokenOptions = {
  repository?: string;
  workflowRef?: string;
  audience?: string;
  issuer?: string;
  leewaySeconds?: number;
  now?: Date | number;
  jwksUrl?: string;
  jwksTtlMs?: number;
  jwksRefreshCooldownMs?: number;
  fetch?: GithubOidcFetch;
};

type GithubOidcJwk = JWK & { kid: string };

type JwksCacheEntry = {
  url: string;
  keys: GithubOidcJwk[];
  expiresAt: number;
};

type InFlightJwksFetch = {
  url: string;
  promise: Promise<GithubOidcJwk[]>;
};

type JwksRefetchRecord = {
  url: string;
  at: number;
};

type ExpectedClaims = {
  issuer: string;
  audience: string;
  repository?: string;
  workflowRef?: string;
  leewaySeconds: number;
  nowMs: number;
};

let jwksCache: JwksCacheEntry | null = null;
let jwksFetchInFlight: InFlightJwksFetch | null = null;
let jwksLastRefetch: JwksRefetchRecord | null = null;
let jwksCacheGeneration = 0;

export function clearGithubOidcJwksCache(): void {
  jwksCache = null;
  jwksFetchInFlight = null;
  jwksLastRefetch = null;
  jwksCacheGeneration += 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isUsableJwk(value: unknown): value is GithubOidcJwk {
  return (
    isRecord(value) &&
    value.kty === "RSA" &&
    typeof value.kid === "string" &&
    value.kid.length > 0
  );
}

function resolveAudience(value: string | undefined): string {
  if (isNonEmptyString(value)) {
    return value;
  }

  const configured = process.env.QUICKOS_OIDC_AUDIENCE;

  return isNonEmptyString(configured) ? configured : DEFAULT_OIDC_AUDIENCE;
}

function resolveLeewaySeconds(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : DEFAULT_CLOCK_TOLERANCE_SECONDS;
}

function resolveJwksTtlMs(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : DEFAULT_JWKS_TTL_MS;
}

function resolveJwksRefreshCooldownMs(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : DEFAULT_JWKS_REFRESH_COOLDOWN_MS;
}

function resolveNowMs(value: Date | number | undefined): number {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : Date.now();
  }

  return typeof value === "number" && Number.isFinite(value)
    ? value
    : Date.now();
}

function extractJwksKeys(body: unknown): GithubOidcJwk[] {
  if (!isRecord(body) || !Array.isArray(body.keys)) {
    throw new GithubOidcError(
      "jwks_fetch_failed",
      "GitHub OIDC JWKS response is invalid",
    );
  }

  const keys = body.keys.filter(isUsableJwk);

  if (keys.length === 0) {
    throw new GithubOidcError(
      "jwks_fetch_failed",
      "GitHub OIDC JWKS contains no usable keys",
    );
  }

  return keys;
}

async function fetchJwks(
  url: string,
  fetchImpl: GithubOidcFetch,
): Promise<GithubOidcJwk[]> {
  let response: Response;

  try {
    response = await fetchImpl(url, {
      headers: { accept: "application/json" },
      cache: "no-store",
    });
  } catch (cause) {
    throw new GithubOidcError(
      "jwks_fetch_failed",
      "Unable to fetch GitHub OIDC JWKS",
      { cause },
    );
  }

  if (!response.ok) {
    throw new GithubOidcError(
      "jwks_fetch_failed",
      "GitHub OIDC JWKS request failed",
    );
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch (cause) {
    throw new GithubOidcError(
      "jwks_fetch_failed",
      "GitHub OIDC JWKS response is not valid JSON",
      { cause },
    );
  }

  return extractJwksKeys(body);
}

async function fetchAndCacheJwks(
  url: string,
  fetchImpl: GithubOidcFetch,
  nowMs: number,
  ttlMs: number,
): Promise<GithubOidcJwk[]> {
  if (jwksFetchInFlight && jwksFetchInFlight.url === url) {
    return jwksFetchInFlight.promise;
  }

  const generation = jwksCacheGeneration;
  const promise = fetchJwks(url, fetchImpl).then((keys) => {
    if (generation === jwksCacheGeneration) {
      jwksCache = { url, keys, expiresAt: nowMs + ttlMs };
    }
    return keys;
  });
  const entry = { url, promise };
  jwksFetchInFlight = entry;

  try {
    return await promise;
  } finally {
    if (jwksFetchInFlight === entry) {
      jwksFetchInFlight = null;
    }
  }
}

async function loadJwks(
  url: string,
  fetchImpl: GithubOidcFetch,
  nowMs: number,
  ttlMs: number,
): Promise<GithubOidcJwk[]> {
  if (jwksCache && jwksCache.url === url && nowMs < jwksCache.expiresAt) {
    return jwksCache.keys;
  }

  return fetchAndCacheJwks(url, fetchImpl, nowMs, ttlMs);
}

async function refetchJwks(
  url: string,
  fetchImpl: GithubOidcFetch,
  nowMs: number,
  ttlMs: number,
  cooldownMs: number,
): Promise<GithubOidcJwk[] | null> {
  if (jwksFetchInFlight && jwksFetchInFlight.url === url) {
    return jwksFetchInFlight.promise;
  }

  if (
    jwksLastRefetch &&
    jwksLastRefetch.url === url &&
    nowMs >= jwksLastRefetch.at &&
    nowMs - jwksLastRefetch.at < cooldownMs
  ) {
    return null;
  }

  const generation = jwksCacheGeneration;
  const keys = await fetchAndCacheJwks(url, fetchImpl, nowMs, ttlMs);
  if (generation === jwksCacheGeneration) {
    jwksLastRefetch = { url, at: nowMs };
  }

  return keys;
}

function matchesAudience(value: unknown, expected: string): boolean {
  if (typeof value === "string") {
    return value === expected;
  }

  if (Array.isArray(value)) {
    return value.some((entry) => entry === expected);
  }

  return false;
}

function readClaimString(
  payload: Record<string, unknown>,
  name: string,
): string {
  const value = payload[name];

  if (value === undefined) {
    throw new GithubOidcError(
      "missing_claims",
      `Missing required claim: ${name}`,
    );
  }

  if (!isNonEmptyString(value)) {
    throw new GithubOidcError("invalid_claims", `Invalid claim: ${name}`);
  }

  return value;
}

function readRequiredDate(
  payload: Record<string, unknown>,
  name: string,
): number {
  const value = payload[name];

  if (value === undefined) {
    throw new GithubOidcError(
      "missing_claims",
      `Missing required claim: ${name}`,
    );
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new GithubOidcError("invalid_claims", `Invalid claim: ${name}`);
  }

  return value;
}

function readOptionalDate(
  payload: Record<string, unknown>,
  name: string,
): number | null {
  const value = payload[name];

  if (value === undefined) {
    return null;
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new GithubOidcError("invalid_claims", `Invalid claim: ${name}`);
  }

  return value;
}

function readOptionalIdentifier(
  payload: Record<string, unknown>,
  name: string,
): string | null {
  const value = payload[name];

  if (value === undefined) {
    return null;
  }

  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }

  if (typeof value === "string" && /^[0-9]+$/.test(value)) {
    return value;
  }

  throw new GithubOidcError("invalid_claims", `Invalid claim: ${name}`);
}

function splitRepository(repository: string): {
  owner: string;
  name: string;
} | null {
  const separator = repository.indexOf("/");

  if (
    separator <= 0 ||
    separator !== repository.lastIndexOf("/") ||
    separator === repository.length - 1
  ) {
    return null;
  }

  return {
    owner: repository.slice(0, separator),
    name: repository.slice(separator + 1),
  };
}

function subjectMatchesRepository(
  payload: Record<string, unknown>,
  sub: string,
  repository: string,
): boolean {
  if (sub.startsWith(`repo:${repository}:`)) {
    return true;
  }

  const parts = splitRepository(repository);

  if (parts === null) {
    return false;
  }

  const ownerId = readOptionalIdentifier(payload, "repository_owner_id");
  const repositoryId = readOptionalIdentifier(payload, "repository_id");

  if (ownerId === null || repositoryId === null) {
    return false;
  }

  return sub.startsWith(
    `repo:${parts.owner}@${ownerId}/${parts.name}@${repositoryId}:`,
  );
}

function validateClaims(
  payload: Record<string, unknown>,
  expected: ExpectedClaims,
): GithubOidcClaims {
  if (payload.iss !== expected.issuer) {
    throw new GithubOidcError("wrong_issuer", "Token issuer is not accepted");
  }

  if (!matchesAudience(payload.aud, expected.audience)) {
    throw new GithubOidcError(
      "wrong_audience",
      "Token audience is not accepted",
    );
  }

  const jti = readClaimString(payload, "jti");
  const repository = readClaimString(payload, "repository");
  const workflowRef = readClaimString(payload, "workflow_ref");
  const sub = readClaimString(payload, "sub");
  const exp = readRequiredDate(payload, "exp");
  const iat = readRequiredDate(payload, "iat");
  const nbf = readOptionalDate(payload, "nbf");
  const nowSeconds = expected.nowMs / 1000;

  if (nowSeconds >= exp + expected.leewaySeconds) {
    throw new GithubOidcError("expired", "Token has expired");
  }

  if (nbf !== null && nbf > nowSeconds + expected.leewaySeconds) {
    throw new GithubOidcError("not_yet_valid", "Token is not yet valid");
  }

  if (iat > nowSeconds + expected.leewaySeconds) {
    throw new GithubOidcError("future_iat", "Token was issued in the future");
  }

  if (expected.repository !== undefined && repository !== expected.repository) {
    throw new GithubOidcError(
      "wrong_repository",
      "Token repository does not match",
    );
  }

  if (
    expected.workflowRef !== undefined &&
    workflowRef !== expected.workflowRef
  ) {
    throw new GithubOidcError(
      "wrong_workflow",
      "Token workflow does not match",
    );
  }

  if (!subjectMatchesRepository(payload, sub, repository)) {
    throw new GithubOidcError(
      "wrong_subject",
      "Token subject does not match its repository",
    );
  }

  return { jti, repository, workflow_ref: workflowRef, sub, exp, iat, nbf };
}

function mapVerificationError(error: unknown): GithubOidcError {
  if (error instanceof errors.JOSEAlgNotAllowed) {
    return new GithubOidcError(
      "unsupported_algorithm",
      "Token algorithm is not accepted",
      { cause: error },
    );
  }

  if (error instanceof errors.JWSSignatureVerificationFailed) {
    return new GithubOidcError("bad_signature", "Token signature is invalid", {
      cause: error,
    });
  }

  if (error instanceof errors.JWSInvalid) {
    return new GithubOidcError("malformed_token", "Token is malformed", {
      cause: error,
    });
  }

  return new GithubOidcError("malformed_token", "Token is malformed", {
    cause: error,
  });
}

export async function verifyGithubOidcToken(
  token: string,
  options: VerifyGithubOidcTokenOptions = {},
): Promise<GithubOidcClaims> {
  if (typeof token !== "string" || token.length === 0) {
    throw new GithubOidcError("malformed_token", "Token is malformed");
  }

  if (token.split(".").length !== 3) {
    throw new GithubOidcError("malformed_token", "Token is malformed");
  }

  let header: ReturnType<typeof decodeProtectedHeader>;

  try {
    header = decodeProtectedHeader(token);
  } catch (cause) {
    throw new GithubOidcError("malformed_token", "Token is malformed", {
      cause,
    });
  }

  if (header.alg !== "RS256") {
    throw new GithubOidcError(
      "unsupported_algorithm",
      "Token algorithm is not accepted",
    );
  }

  const kid = header.kid;

  if (!isNonEmptyString(kid)) {
    throw new GithubOidcError(
      "unknown_key",
      "Token does not identify a signing key",
    );
  }

  const issuer = isNonEmptyString(options.issuer)
    ? options.issuer
    : GITHUB_OIDC_ISSUER;
  const audience = resolveAudience(options.audience);
  const leewaySeconds = resolveLeewaySeconds(options.leewaySeconds);
  const nowMs = resolveNowMs(options.now);
  const jwksUrl = isNonEmptyString(options.jwksUrl)
    ? options.jwksUrl
    : GITHUB_OIDC_JWKS_URL;
  const ttlMs = resolveJwksTtlMs(options.jwksTtlMs);
  const cooldownMs = resolveJwksRefreshCooldownMs(
    options.jwksRefreshCooldownMs,
  );
  const fetchImpl = options.fetch ?? globalThis.fetch;

  let keys = await loadJwks(jwksUrl, fetchImpl, nowMs, ttlMs);
  let jwk = keys.find((candidate) => candidate.kid === kid);

  if (!jwk) {
    const refreshed = await refetchJwks(
      jwksUrl,
      fetchImpl,
      nowMs,
      ttlMs,
      cooldownMs,
    );
    if (refreshed !== null) {
      keys = refreshed;
      jwk = keys.find((candidate) => candidate.kid === kid);
    }
  }

  if (!jwk) {
    throw new GithubOidcError(
      "unknown_key",
      "No matching GitHub OIDC signing key",
    );
  }

  let key: CryptoKey;

  try {
    const imported = await importJWK(jwk, "RS256");

    if (!(imported instanceof CryptoKey)) {
      throw new Error("Imported key is not a CryptoKey");
    }

    key = imported;
  } catch (cause) {
    throw new GithubOidcError(
      "unknown_key",
      "GitHub OIDC signing key is invalid",
      { cause },
    );
  }

  let payloadBytes: Uint8Array;

  try {
    const verified = await compactVerify(token, key, {
      algorithms: ["RS256"],
    });
    payloadBytes = verified.payload;
  } catch (error) {
    throw mapVerificationError(error);
  }

  let payload: unknown;

  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch (cause) {
    throw new GithubOidcError("malformed_token", "Token is malformed", {
      cause,
    });
  }

  if (!isRecord(payload)) {
    throw new GithubOidcError("invalid_claims", "Token claims are invalid");
  }

  return validateClaims(payload, {
    issuer,
    audience,
    repository: options.repository,
    workflowRef: options.workflowRef,
    leewaySeconds,
    nowMs,
  });
}
