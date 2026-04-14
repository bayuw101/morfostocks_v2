"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createEmptyAuthState,
  getDisplayName,
  getJwtExpiryIso,
  getPrivilegeLabel,
  getStockbitLoginTokenClaims,
  hasValidLoginSession,
  isExpiredTimestamp,
  STOCKBIT_AUTH_CHANGED_EVENT,
  type StockbitAuthState,
  type StockbitLoginPayload,
  type StockbitLoginTokenClaims,
} from "@/lib/stockbit-auth";
import {
  clearAuthState,
  createFreshPlayerId,
  getApiErrorMessage,
  getOrCreatePlayerId,
  getStoredAuthState,
  persistAuthState,
} from "@/lib/stockbit-auth-client";

type LoginResult =
  | { ok: true }
  | { ok: false; error: string; newDevice?: false }
  | { ok: false; error?: string; newDevice: true; deviceName?: string };

type PendingVerificationResult =
  | { status: "pending"; message?: string }
  | { status: "completed" }
  | { status: "error"; error: string };

type ValidateSessionResult =
  | { ok: true }
  | { ok: false; reason: "missing_token" | "invalid_token" | "validation_error"; error: string };

type NewDevicePromptResult =
  | {
      ok: true;
      target?: string;
      promptToken?: string;
      nextAttemptTime?: string;
    }
  | {
      ok: false;
      error: string;
    };

type NormalizedLoginData = {
  user?: NonNullable<StockbitAuthState["login"]>["user"];
  access?: {
    token?: string;
    expired_at?: string;
  };
  refresh?: {
    token?: string;
    expired_at?: string;
  };
  support?: {
    id?: string;
  };
};

type StockbitProfilePayload = {
  id?: number;
  email?: string;
  privilege?: {
    name?: string;
    code?: number;
  };
  exchange?: string;
  support?: {
    id?: string;
  };
  profile?: {
    username?: string;
    fullname?: string;
    country?: string;
    avatar?: {
      default?: string;
      medium?: string;
      thumb?: string;
    };
  };
};

interface StockbitAuthContextValue {
  ready: boolean;
  auth: StockbitAuthState | null;
  isAuthenticated: boolean;
  isValidatingSession: boolean;
  login: (input: { user: string; password: string }) => Promise<LoginResult>;
  loginWithToken: (token: string) => Promise<LoginResult>;
  retryPendingLogin: () => Promise<LoginResult>;
  checkPendingDeviceVerification: () => Promise<PendingVerificationResult>;
  validateSession: () => Promise<ValidateSessionResult>;
  logout: () => Promise<void>;
  refreshPlayerId: () => Promise<void>;
  displayName: string;
  privilegeLabel: string;
}

const StockbitAuthContext = createContext<StockbitAuthContextValue | null>(null);

type ApiResponsePayload = Record<string, unknown> | null;

async function parseApiResponse(response: Response) {
  const text = await response.text();

  try {
    return text ? (JSON.parse(text) as ApiResponsePayload) : null;
  } catch {
    return {
      message: text || response.statusText,
    };
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asLoginData(value: unknown): Parameters<typeof normalizeLoginData>[0] {
  return asRecord(value) as Parameters<typeof normalizeLoginData>[0];
}

function normalizeLoginData(
  loginData:
    | {
        user?: NonNullable<StockbitAuthState["login"]>["user"];
        token_data?: {
          access?: {
            token?: string;
            expired_at?: string;
          };
          refresh?: {
            token?: string;
            expired_at?: string;
          };
        };
        access?: {
          token?: string;
          expired_at?: string;
        };
        refresh?: {
          token?: string;
          expired_at?: string;
        };
        support?: {
          id?: string;
        };
      }
    | null,
): NormalizedLoginData {
  return {
    user: loginData?.user,
    access: loginData?.token_data?.access ?? loginData?.access,
    refresh: loginData?.token_data?.refresh ?? loginData?.refresh,
    support: loginData?.support,
  };
}

function getPendingApprovalMessage(status?: string, fallback?: string) {
  switch (status) {
    case "PROMPT_STATUS_APPROVED":
      return "Approval diterima. Menyelesaikan login...";
    case "PROMPT_STATUS_WAITING":
    case "PROMPT_STATUS_PENDING":
    case "PROMPT_STATUS_SENT":
      return "Menunggu approval dari aplikasi Stockbit.";
    case "PROMPT_STATUS_REJECTED":
      return "Approval ditolak dari aplikasi Stockbit.";
    case "PROMPT_STATUS_EXPIRED":
      return "Permintaan approval sudah kedaluwarsa. Refresh Player ID lalu login ulang.";
    default:
      return fallback || "Menunggu approval dari aplikasi Stockbit.";
  }
}

function resolveStockbitAvatarUrl(rawPath?: string) {
  if (!rawPath) return undefined;
  if (/^https?:\/\//i.test(rawPath)) return rawPath;

  return `https://avatar.stockbit.com/${rawPath.replace(/^\/+/, "")}`;
}

function buildUserFromProfile(
  profile: StockbitProfilePayload | null,
  claims: StockbitLoginTokenClaims,
): NonNullable<StockbitAuthState["login"]>["user"] {
  const fallbackUserId = Number(claims.data.uid);

  return {
    id: typeof profile?.id === "number" ? profile.id : Number.isFinite(fallbackUserId) ? fallbackUserId : 0,
    username: profile?.profile?.username || claims.data.use,
    email: profile?.email || claims.data.ema,
    fullname: profile?.profile?.fullname || claims.data.ful,
    avatar: resolveStockbitAvatarUrl(
      profile?.profile?.avatar?.medium ||
        profile?.profile?.avatar?.default ||
        profile?.profile?.avatar?.thumb,
    ),
    country: profile?.profile?.country || claims.data.cou,
    privilege: profile?.privilege,
    exchange: profile?.exchange,
  };
}

export function StockbitAuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<StockbitAuthState | null>(null);
  const [ready, setReady] = useState(false);
  const [isValidatingSession, setIsValidatingSession] = useState(false);

  const syncFromStorage = useCallback(async () => {
    const playerId = await getOrCreatePlayerId();
    const stored = getStoredAuthState();

    const nextState = stored
      ? {
          ...createEmptyAuthState(playerId),
          ...stored,
          playerId,
        }
      : createEmptyAuthState(playerId);

    if (nextState.login?.accessToken && !nextState.login.accessExpiredAt) {
      nextState.login.accessExpiredAt = getJwtExpiryIso(nextState.login.accessToken);
    }
    if (nextState.login?.refreshToken && !nextState.login.refreshExpiredAt) {
      nextState.login.refreshExpiredAt = getJwtExpiryIso(nextState.login.refreshToken);
    }

    if (nextState.login && isExpiredTimestamp(nextState.login.accessExpiredAt)) {
      nextState.login = undefined;
      nextState.trading = undefined;
      nextState.websocket = null;
      nextState.pendingTrustedDevice = null;
    }

    setAuth(nextState);
    setReady(true);

    return nextState;
  }, []);

  useEffect(() => {
    const bootstrapId = window.setTimeout(() => {
      void syncFromStorage();
    }, 0);

    const handleAuthChanged = () => {
      void syncFromStorage();
    };
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === "morfostocks:stockbit-auth") {
        void syncFromStorage();
      }
    };

    window.addEventListener(STOCKBIT_AUTH_CHANGED_EVENT, handleAuthChanged);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.clearTimeout(bootstrapId);
      window.removeEventListener(STOCKBIT_AUTH_CHANGED_EVENT, handleAuthChanged);
      window.removeEventListener("storage", handleStorage);
    };
  }, [syncFromStorage]);

  const commitState = useCallback(async (nextState: StockbitAuthState | null) => {
    setAuth(nextState);
    await persistAuthState(nextState);
  }, []);

  const finalizeLoginSession = useCallback(
    async (payload: StockbitLoginPayload, loginData: Parameters<typeof normalizeLoginData>[0]) => {
      const normalizedLoginData = normalizeLoginData(loginData);

      if (!normalizedLoginData.access?.token || !normalizedLoginData.user) {
        throw new Error("Respons login Stockbit tidak lengkap.");
      }

      const nextState: StockbitAuthState = {
        ...(auth ?? createEmptyAuthState(payload.player_id)),
        version: 1,
        playerId: payload.player_id,
        lastUsername: payload.user,
        login: {
          accessToken: normalizedLoginData.access.token,
          accessExpiredAt:
            normalizedLoginData.access.expired_at ||
            getJwtExpiryIso(normalizedLoginData.access.token),
          refreshToken: normalizedLoginData.refresh?.token,
          refreshExpiredAt:
            normalizedLoginData.refresh?.expired_at ||
            getJwtExpiryIso(normalizedLoginData.refresh?.token),
          user: normalizedLoginData.user,
          supportId: normalizedLoginData.support?.id,
        },
        trading: undefined,
        websocket: null,
        pendingTrustedDevice: null,
        updatedAt: new Date().toISOString(),
      };

      await commitState(nextState);
    },
    [auth, commitState],
  );

  const sendNewDevicePrompt = useCallback(async (loginToken: string): Promise<NewDevicePromptResult> => {
    const response = await fetch("/api/stockbit-auth/new-device/prompt-send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        token: loginToken,
      }),
    });
    const parsed = await parseApiResponse(response);

    if (!response.ok) {
      return {
        ok: false,
        error: getApiErrorMessage(parsed, "Gagal mengirim prompt trusted device."),
      };
    }

    const data = asRecord(parsed?.data);

    return {
      ok: true,
      target: typeof data?.target === "string" ? data.target : undefined,
      promptToken: typeof data?.prompt_token === "string" ? data.prompt_token : undefined,
      nextAttemptTime:
        typeof data?.next_attempt_time === "string" ? data.next_attempt_time : undefined,
    };
  }, []);

  const loginWithToken = useCallback(
    async (rawToken: string): Promise<LoginResult> => {
      const normalizedToken = rawToken.replace(/\s+/g, "").trim();
      const claims = getStockbitLoginTokenClaims(normalizedToken);

      if (!normalizedToken) {
        return {
          ok: false,
          error: "Paste login token Stockbit terlebih dahulu.",
        };
      }

      if (!claims) {
        return {
          ok: false,
          error: "Format token tidak valid. Gunakan login JWT Stockbit dengan payload v1.",
        };
      }

      if (isExpiredTimestamp(getJwtExpiryIso(normalizedToken))) {
        return {
          ok: false,
          error: "Login token sudah kedaluwarsa. Gunakan token yang masih fresh.",
        };
      }

      const websocketResponse = await fetch("/api/stockbit-auth/websocket-key", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${normalizedToken}`,
        },
        cache: "no-store",
      });
      const websocketPayload = await parseApiResponse(websocketResponse);

      if (!websocketResponse.ok) {
        return {
          ok: false,
          error: getApiErrorMessage(websocketPayload, "Validasi login token gagal."),
        };
      }

      const profileResponse = await fetch(
        `/api/stockbit-auth/profile/${encodeURIComponent(claims.data.use)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${normalizedToken}`,
          },
          cache: "no-store",
        },
      );
      const profilePayload = await parseApiResponse(profileResponse);

      if (!profileResponse.ok) {
        return {
          ok: false,
          error: getApiErrorMessage(profilePayload, "Gagal mengambil profil Stockbit."),
        };
      }

      const profileData = asRecord(profilePayload?.data) as StockbitProfilePayload | null;
      const playerId = auth?.playerId || (await getOrCreatePlayerId());
      const websocketData = asRecord(websocketPayload?.data);
      const websocketKey = typeof websocketData?.key === "string" ? websocketData.key : null;
      const nextState: StockbitAuthState = {
        ...(auth ?? createEmptyAuthState(playerId)),
        version: 1,
        playerId,
        lastUsername: claims.data.use,
        login: {
          accessToken: normalizedToken,
          accessExpiredAt: getJwtExpiryIso(normalizedToken),
          refreshToken: undefined,
          refreshExpiredAt: undefined,
          user: buildUserFromProfile(profileData, claims),
          supportId: profileData?.support?.id,
        },
        trading: undefined,
        websocket: websocketKey
          ? {
              key: websocketKey,
              fetchedAt: new Date().toISOString(),
            }
          : null,
        pendingTrustedDevice: null,
        updatedAt: new Date().toISOString(),
      };

      await commitState(nextState);

      return { ok: true };
    },
    [auth, commitState],
  );

  const loginWithPayload = useCallback(
    async (payload: StockbitLoginPayload): Promise<LoginResult> => {
      const response = await fetch("/api/stockbit-auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const parsed = await parseApiResponse(response);

      if (!response.ok) {
        return {
          ok: false,
          error: getApiErrorMessage(parsed, "Login gagal."),
        };
      }

      const data = asRecord(parsed?.data);
      const loginData = asLoginData(data?.login);
      const newDevice = asRecord(data?.new_device);
      const trustedDevice = asRecord(newDevice?.trusted_device);
      const trustedDeviceLoginToken =
        typeof trustedDevice?.login_token === "string" ? trustedDevice.login_token : null;
      const trustedDeviceName =
        typeof trustedDevice?.device_name === "string" ? trustedDevice.device_name : undefined;

      if (trustedDeviceLoginToken) {
        const promptResult = await sendNewDevicePrompt(trustedDeviceLoginToken);
        const nextState: StockbitAuthState = {
          ...(auth ?? createEmptyAuthState(payload.player_id)),
          version: 1,
          playerId: payload.player_id,
          lastUsername: payload.user,
          login: undefined,
          trading: undefined,
          websocket: null,
          pendingTrustedDevice: {
            loginToken: trustedDeviceLoginToken,
            deviceName: trustedDeviceName,
            requestedAt: new Date().toISOString(),
            promptTarget: promptResult.ok
              ? promptResult.target || trustedDeviceName
              : trustedDeviceName,
            promptToken: promptResult.ok ? promptResult.promptToken : undefined,
            nextAttemptTime: promptResult.ok ? promptResult.nextAttemptTime : undefined,
            promptError: promptResult.ok ? undefined : promptResult.error,
            payload,
          },
          updatedAt: new Date().toISOString(),
        };

        await commitState(nextState);

        return {
          ok: false,
          newDevice: true,
          deviceName: trustedDeviceName,
          error: promptResult.ok ? undefined : promptResult.error,
        };
      }

      try {
        await finalizeLoginSession(payload, loginData);
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Respons login tidak valid.",
        };
      }

      return { ok: true };
    },
    [auth, commitState, finalizeLoginSession, sendNewDevicePrompt],
  );

  const login = useCallback(
    async ({ user, password }: { user: string; password: string }): Promise<LoginResult> => {
      const playerId = auth?.playerId || (await getOrCreatePlayerId());

      const payload: StockbitLoginPayload = {
        user: user.trim(),
        password,
        recaptcha_token: "",
        recaptcha_version: "RECAPTCHA_VERSION_3",
        player_id: playerId,
      };

      return loginWithPayload(payload);
    },
    [auth?.playerId, loginWithPayload],
  );

  const refreshPlayerId = useCallback(async () => {
    const playerId = createFreshPlayerId();
    const nextState: StockbitAuthState = {
      ...createEmptyAuthState(playerId),
      lastUsername: auth?.lastUsername,
      updatedAt: new Date().toISOString(),
    };

    await commitState(nextState);
  }, [auth?.lastUsername, commitState]);

  const retryPendingLogin = useCallback(async (): Promise<LoginResult> => {
    const pendingPayload = auth?.pendingTrustedDevice?.payload;

    if (!pendingPayload) {
      return {
        ok: false,
        error: "Tidak ada pending trusted-device approval.",
      };
    }

    return loginWithPayload(pendingPayload);
  }, [auth?.pendingTrustedDevice?.payload, loginWithPayload]);

  const checkPendingDeviceVerification = useCallback(async (): Promise<PendingVerificationResult> => {
    const promptToken = auth?.pendingTrustedDevice?.promptToken;
    const pendingPayload = auth?.pendingTrustedDevice?.payload;
    const loginToken = auth?.pendingTrustedDevice?.loginToken;

    if (!promptToken || !pendingPayload || !loginToken) {
      return {
        status: "error",
        error: "Token verifikasi trusted device tidak ditemukan.",
      };
    }

    const response = await fetch(
      `/api/stockbit-auth/new-device/verified-result?token=${encodeURIComponent(promptToken)}`,
      {
        method: "GET",
        cache: "no-store",
      },
    );
    const parsed = await parseApiResponse(response);

    if (!response.ok) {
      return {
        status: "error",
        error: getApiErrorMessage(parsed, "Gagal memeriksa status approval dari HP."),
      };
    }

    const data = asRecord(parsed?.data);
    const promptStatus = typeof data?.status === "string" ? data.status : undefined;
    const acknowledgeToken =
      typeof data?.acknowledge_token === "string" ? data.acknowledge_token : undefined;

    if (promptStatus === "PROMPT_STATUS_APPROVED") {
      if (!acknowledgeToken || typeof acknowledgeToken !== "string") {
        return {
          status: "error",
          error: "Approval berhasil, tapi acknowledge token tidak tersedia.",
        };
      }

      const verifyResponse = await fetch("/api/stockbit-auth/new-device/prompt-verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token: loginToken,
          acknowledge_token: acknowledgeToken,
        }),
      });
      const verifyPayload = await parseApiResponse(verifyResponse);

      if (!verifyResponse.ok) {
        return {
          status: "error",
          error: getApiErrorMessage(
            verifyPayload,
            "Approval diterima, tapi verifikasi login akhirnya gagal.",
          ),
        };
      }

      try {
        await finalizeLoginSession(pendingPayload, asLoginData(verifyPayload?.data));
        return {
          status: "completed",
        };
      } catch (error) {
        return {
          status: "error",
          error: error instanceof Error ? error.message : "Respons verifikasi tidak valid.",
        };
      }
    }

    const resultRecord = asRecord(data?.result);
    const resolvedLoginData =
      asLoginData(data?.login) ||
      asLoginData(resultRecord?.login) ||
      (asLoginData(resultRecord) &&
      (normalizeLoginData(asLoginData(resultRecord)).access?.token ||
        normalizeLoginData(asLoginData(resultRecord)).user)
        ? asLoginData(resultRecord)
        : null) ||
      (normalizeLoginData(asLoginData(data)).access?.token && normalizeLoginData(asLoginData(data)).user
        ? asLoginData(data)
        : null);

    if (
      normalizeLoginData(resolvedLoginData).access?.token &&
      normalizeLoginData(resolvedLoginData).user
    ) {
      try {
        await finalizeLoginSession(pendingPayload, resolvedLoginData);
        return {
          status: "completed",
        };
      } catch (error) {
        return {
          status: "error",
          error: error instanceof Error ? error.message : "Respons verifikasi tidak valid.",
        };
      }
    }

    return {
      status: "pending",
      message: getPendingApprovalMessage(
        promptStatus,
        getApiErrorMessage(parsed, "Menunggu approval dari aplikasi Stockbit."),
      ),
    };
  }, [
    auth?.pendingTrustedDevice?.loginToken,
    auth?.pendingTrustedDevice?.payload,
    auth?.pendingTrustedDevice?.promptToken,
    finalizeLoginSession,
  ]);

  const logout = useCallback(async () => {
    setAuth(null);
    await clearAuthState();
  }, []);

  const validateSession = useCallback(
    async (): Promise<ValidateSessionResult> => {
      const accessToken = auth?.login?.accessToken?.trim();

      if (!accessToken) {
        return {
          ok: false,
          reason: "missing_token",
          error: "Sesi Stockbit tidak ditemukan.",
        };
      }

      setIsValidatingSession(true);

      try {
        const response = await fetch("/api/stockbit-auth/websocket-key", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          cache: "no-store",
        });
        const parsed = await parseApiResponse(response);

        if (response.ok) {
          return { ok: true };
        }

        const message = getApiErrorMessage(parsed, "Validasi sesi Stockbit gagal.");

        if (response.status === 401 || response.status === 403) {
          await logout();
          return {
            ok: false,
            reason: "invalid_token",
            error: message,
          };
        }

        return {
          ok: false,
          reason: "validation_error",
          error: message,
        };
      } catch (error) {
        return {
          ok: false,
          reason: "validation_error",
          error: error instanceof Error ? error.message : "Validasi sesi Stockbit gagal.",
        };
      } finally {
        setIsValidatingSession(false);
      }
    },
    [auth?.login?.accessToken, logout],
  );

  const value = useMemo<StockbitAuthContextValue>(
    () => ({
      ready,
      auth,
      isAuthenticated: hasValidLoginSession(auth),
      isValidatingSession,
      login,
      loginWithToken,
      retryPendingLogin,
      checkPendingDeviceVerification,
      validateSession,
      logout,
      refreshPlayerId,
      displayName: getDisplayName(auth?.login?.user),
      privilegeLabel: getPrivilegeLabel(auth?.login?.user),
    }),
    [
      auth,
      checkPendingDeviceVerification,
      isValidatingSession,
      login,
      loginWithToken,
      logout,
      ready,
      refreshPlayerId,
      retryPendingLogin,
      validateSession,
    ],
  );

  return <StockbitAuthContext.Provider value={value}>{children}</StockbitAuthContext.Provider>;
}

export function useStockbitAuth() {
  const context = useContext(StockbitAuthContext);

  if (!context) {
    throw new Error("useStockbitAuth must be used inside StockbitAuthProvider.");
  }

  return context;
}
