"use client";

import {
  getJwtExpiryIso,
  STOCKBIT_AUTH_CHANGED_EVENT,
  STOCKBIT_AUTH_STORAGE_KEY,
  STOCKBIT_PLAYER_ID_STORAGE_KEY,
  type StockbitAuthState,
} from "@/lib/stockbit-auth";

type ApiPayload =
  | {
      message?: string;
      error?: string;
      data?: {
        message?: string;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    }
  | null
  | undefined;

function generatePlayerIdValue() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : randomUuidFallback();
}

function randomUuidFallback() {
  const segment = () =>
    Math.floor((1 + Math.random()) * 0x10000)
      .toString(16)
      .slice(1);

  return `${segment()}${segment()}-${segment()}-4${segment().slice(1)}-${(
    (8 + Math.random() * 4) |
    0
  ).toString(16)}${segment().slice(1)}-${segment()}${segment()}${segment()}`;
}

function dispatchAuthChanged(state: StockbitAuthState | null) {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent(STOCKBIT_AUTH_CHANGED_EVENT, {
      detail: state,
    }),
  );
}

export function getStoredAuthState() {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STOCKBIT_AUTH_STORAGE_KEY);
    if (!raw) return null;

    return JSON.parse(raw) as StockbitAuthState;
  } catch {
    return null;
  }
}

export async function getOrCreatePlayerId() {
  if (typeof window === "undefined") return "";

  const existing = window.localStorage.getItem(STOCKBIT_PLAYER_ID_STORAGE_KEY);
  if (existing) return existing;

  const nextId = generatePlayerIdValue();
  window.localStorage.setItem(STOCKBIT_PLAYER_ID_STORAGE_KEY, nextId);

  return nextId;
}

export function createFreshPlayerId() {
  if (typeof window === "undefined") return "";

  const nextId = generatePlayerIdValue();
  window.localStorage.setItem(STOCKBIT_PLAYER_ID_STORAGE_KEY, nextId);

  return nextId;
}

export async function persistAuthState(state: StockbitAuthState | null) {
  if (typeof window === "undefined") return;

  if (state) {
    const normalizedState: StockbitAuthState = {
      ...state,
      login: state.login
        ? {
            ...state.login,
            accessExpiredAt: state.login.accessExpiredAt || getJwtExpiryIso(state.login.accessToken),
            refreshExpiredAt:
              state.login.refreshExpiredAt || getJwtExpiryIso(state.login.refreshToken),
          }
        : undefined,
      updatedAt: state.updatedAt || new Date().toISOString(),
    };

    window.localStorage.setItem(STOCKBIT_AUTH_STORAGE_KEY, JSON.stringify(normalizedState));
    window.localStorage.setItem(STOCKBIT_PLAYER_ID_STORAGE_KEY, normalizedState.playerId);
    dispatchAuthChanged(normalizedState);

    return;
  }

  window.localStorage.removeItem(STOCKBIT_AUTH_STORAGE_KEY);
  dispatchAuthChanged(null);
}

export async function clearAuthState() {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STOCKBIT_AUTH_STORAGE_KEY);
  }

  dispatchAuthChanged(null);
}

function extractErrorMessage(payload: ApiPayload, fallback: string) {
  return payload?.message || payload?.error || payload?.data?.message || fallback;
}

export function getApiErrorMessage(payload: ApiPayload, fallback: string) {
  return extractErrorMessage(payload, fallback);
}
