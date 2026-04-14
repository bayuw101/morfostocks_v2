import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAuthState,
  getStoredAuthState,
  persistAuthState,
} from "@/lib/stockbit-auth-client";
import {
  createEmptyAuthState,
  getJwtExpiryIso,
  STOCKBIT_AUTH_CHANGED_EVENT,
  STOCKBIT_AUTH_STORAGE_KEY,
} from "@/lib/stockbit-auth";

function createJwt(payload: Record<string, unknown>) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");

  return `${header}.${body}.signature`;
}

describe("stockbit-auth-client storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("persists auth state and dispatches auth-changed event", async () => {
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
    const handler = vi.fn();
    window.addEventListener(STOCKBIT_AUTH_CHANGED_EVENT, handler);

    await persistAuthState({
      ...createEmptyAuthState("player-1"),
      login: {
        accessToken: token,
        accessExpiredAt: getJwtExpiryIso(token),
        user: {
          id: 42,
          username: "bayu",
          email: "bayu@example.com",
        },
      },
    });

    expect(window.localStorage.getItem(STOCKBIT_AUTH_STORAGE_KEY)).toBeTruthy();
    expect(getStoredAuthState()?.playerId).toBe("player-1");
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("clears stored auth state", async () => {
    window.localStorage.setItem(
      STOCKBIT_AUTH_STORAGE_KEY,
      JSON.stringify(createEmptyAuthState("player-1")),
    );

    await clearAuthState();

    expect(window.localStorage.getItem(STOCKBIT_AUTH_STORAGE_KEY)).toBeNull();
    expect(getStoredAuthState()).toBeNull();
  });
});
