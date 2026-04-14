export const STOCKBIT_AUTH_STORAGE_KEY = "morfostocks:stockbit-auth";
export const STOCKBIT_PLAYER_ID_STORAGE_KEY = "morfostocks:stockbit-player-id";
export const STOCKBIT_AUTH_CHANGED_EVENT = "morfostocks:auth-changed";

export interface StockbitPrivilege {
  name?: string;
  code?: number;
}

export interface StockbitUser {
  id: number;
  username: string;
  email: string;
  fullname?: string;
  avatar?: string;
  country?: string;
  privilege?: StockbitPrivilege;
  exchange?: string;
}

export interface StockbitLoginTokenClaimsData {
  use: string;
  ema: string;
  ful: string;
  ses: string;
  dvc: string;
  uid: number | string;
  cou: string;
}

export interface StockbitLoginTokenClaims {
  data: StockbitLoginTokenClaimsData;
  exp: number;
  iat: number;
  iss: string;
  jti: string;
  nbf: number;
  ver: string;
}

export interface StockbitLoginPayload {
  user: string;
  password: string;
  recaptcha_token: string;
  recaptcha_version: string;
  player_id: string;
}

export interface PendingTrustedDevice {
  loginToken: string;
  deviceName?: string;
  requestedAt: string;
  promptTarget?: string;
  promptToken?: string;
  nextAttemptTime?: string;
  promptError?: string;
  payload: StockbitLoginPayload;
}

export interface StockbitLoginSession {
  accessToken: string;
  accessExpiredAt?: string;
  refreshToken?: string;
  refreshExpiredAt?: string;
  user: StockbitUser;
  supportId?: string;
}

export interface StockbitTradingSession {
  accessToken: string;
  accessExpiredAt?: string;
  refreshToken?: string;
  refreshExpiredAt?: string;
}

export interface StockbitWebsocketState {
  key: string;
  fetchedAt: string;
}

export interface StockbitAuthState {
  version: 1;
  playerId: string;
  lastUsername?: string;
  login?: StockbitLoginSession;
  trading?: StockbitTradingSession;
  websocket?: StockbitWebsocketState | null;
  pendingTrustedDevice?: PendingTrustedDevice | null;
  updatedAt: string;
}

type JwtPayload = {
  exp?: number;
  uid?: number | string;
  data?: Record<string, unknown>;
  iat?: number;
  iss?: string;
  jti?: string;
  nbf?: number;
  ver?: string;
};

const DEFAULT_EXPIRY_SKEW_MS = 30_000;

function decodeBase64Url(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4);

  if (typeof window === "undefined" && typeof Buffer !== "undefined") {
    return Buffer.from(padded, "base64").toString("utf8");
  }

  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  throw new Error("Base64 decoding is not available in this environment.");
}

export function decodeJwtPayload(token?: string | null): JwtPayload | null {
  if (!token) return null;

  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;

    return JSON.parse(decodeBase64Url(parts[1])) as JwtPayload;
  } catch {
    return null;
  }
}

export function getJwtExpiryIso(token?: string | null) {
  const payload = decodeJwtPayload(token);
  if (!payload?.exp || !Number.isFinite(payload.exp)) {
    return undefined;
  }

  return new Date(payload.exp * 1000).toISOString();
}

export function isExpiredTimestamp(isoTimestamp?: string | null, skewMs = DEFAULT_EXPIRY_SKEW_MS) {
  if (!isoTimestamp) return true;

  const timestamp = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(timestamp)) return true;

  return timestamp <= Date.now() + skewMs;
}

export function getStockbitLoginTokenClaims(
  token?: string | null,
): StockbitLoginTokenClaims | null {
  const payload = decodeJwtPayload(token);
  const data = payload?.data;

  if (!payload || !data) return null;
  if (payload.iss !== "STOCKBIT" || payload.ver !== "v1") return null;
  if (
    !Number.isFinite(payload.exp) ||
    !Number.isFinite(payload.iat) ||
    !Number.isFinite(payload.nbf)
  ) {
    return null;
  }
  if (typeof payload.jti !== "string" || payload.jti.trim().length === 0) {
    return null;
  }

  const use = data.use;
  const ema = data.ema;
  const ful = data.ful;
  const ses = data.ses;
  const dvc = data.dvc;
  const uid = data.uid;
  const cou = data.cou;

  if (
    typeof use !== "string" ||
    typeof ema !== "string" ||
    typeof ful !== "string" ||
    typeof ses !== "string" ||
    typeof dvc !== "string" ||
    (typeof uid !== "string" && typeof uid !== "number") ||
    typeof cou !== "string"
  ) {
    return null;
  }

  return {
    data: {
      use,
      ema,
      ful,
      ses,
      dvc,
      uid,
      cou,
    },
    exp: payload.exp!,
    iat: payload.iat!,
    iss: payload.iss,
    jti: payload.jti,
    nbf: payload.nbf!,
    ver: payload.ver,
  };
}

export function getDisplayName(user?: StockbitUser | null) {
  if (!user) return "Stockbit User";

  const fullname = user.fullname?.trim();
  if (fullname) return fullname;
  if (user.username?.trim()) return user.username;
  if (user.email?.trim()) return user.email;

  return "Stockbit User";
}

export function getPrivilegeLabel(user?: StockbitUser | null) {
  const raw = user?.privilege?.name?.trim();
  if (!raw) return "Member";

  return raw
    .replace(/^PRIVILEGE_/, "")
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function createEmptyAuthState(playerId: string): StockbitAuthState {
  return {
    version: 1,
    playerId,
    websocket: null,
    pendingTrustedDevice: null,
    updatedAt: new Date().toISOString(),
  };
}

export function hasValidLoginSession(state?: StockbitAuthState | null) {
  return Boolean(state?.login?.accessToken && !isExpiredTimestamp(state.login.accessExpiredAt));
}
