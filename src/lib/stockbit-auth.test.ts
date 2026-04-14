import { describe, expect, it } from "vitest";
import {
  createEmptyAuthState,
  getJwtExpiryIso,
  getStockbitLoginTokenClaims,
  hasValidLoginSession,
  type StockbitAuthState,
} from "@/lib/stockbit-auth";

function createJwt(payload: Record<string, unknown>) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");

  return `${header}.${body}.signature`;
}

describe("stockbit-auth helpers", () => {
  it("parses valid Stockbit login token claims", () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = createJwt({
      data: {
        use: "bayu",
        ema: "bayu@example.com",
        ful: "Bayu Morfostocks",
        ses: "session-id",
        dvc: "device-id",
        uid: 42,
        cou: "ID",
      },
      exp,
      iat: exp - 120,
      iss: "STOCKBIT",
      jti: "jti-123",
      nbf: exp - 120,
      ver: "v1",
    });

    const claims = getStockbitLoginTokenClaims(token);

    expect(claims?.data.use).toBe("bayu");
    expect(claims?.data.uid).toBe(42);
    expect(getJwtExpiryIso(token)).toBe(new Date(exp * 1000).toISOString());
  });

  it("rejects token with non-Stockbit issuer", () => {
    const token = createJwt({
      data: {
        use: "bayu",
        ema: "bayu@example.com",
        ful: "Bayu Morfostocks",
        ses: "session-id",
        dvc: "device-id",
        uid: 42,
        cou: "ID",
      },
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      iss: "OTHER",
      jti: "jti-123",
      nbf: Math.floor(Date.now() / 1000),
      ver: "v1",
    });

    expect(getStockbitLoginTokenClaims(token)).toBeNull();
  });

  it("creates empty auth state and reports valid login sessions", () => {
    const token = createJwt({
      data: {
        use: "bayu",
        ema: "bayu@example.com",
        ful: "Bayu Morfostocks",
        ses: "session-id",
        dvc: "device-id",
        uid: 42,
        cou: "ID",
      },
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      iss: "STOCKBIT",
      jti: "jti-123",
      nbf: Math.floor(Date.now() / 1000),
      ver: "v1",
    });
    const baseState = createEmptyAuthState("player-1");
    const authState: StockbitAuthState = {
      ...baseState,
      login: {
        accessToken: token,
        accessExpiredAt: getJwtExpiryIso(token),
        user: {
          id: 42,
          username: "bayu",
          email: "bayu@example.com",
        },
      },
    };

    expect(baseState.playerId).toBe("player-1");
    expect(baseState.pendingTrustedDevice).toBeNull();
    expect(hasValidLoginSession(authState)).toBe(true);
  });
});
