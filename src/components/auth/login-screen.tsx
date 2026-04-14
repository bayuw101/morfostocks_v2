"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  AtSign,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  ShieldEllipsis,
  Smartphone,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LogoLockup } from "@/components/ui/logo-lockup";
import { Panel } from "@/components/ui/panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TextField } from "@/components/ui/text-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { appRoutes } from "@/config/routes";

type LoginMode = "credentials" | "token";

function formatNextAttemptLabel(isoTimestamp?: string | null) {
  if (!isoTimestamp || isoTimestamp === "0001-01-01T00:00:00Z") return null;

  const timestamp = new Date(isoTimestamp);
  if (Number.isNaN(timestamp.getTime())) return isoTimestamp;

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

export function LoginScreen() {
  const router = useRouter();
  const { toast } = useToast();
  const [isRedirecting, startTransition] = useTransition();
  const {
    auth,
    ready,
    isAuthenticated,
    login,
    loginWithToken,
    retryPendingLogin,
    checkPendingDeviceVerification,
    refreshPlayerId,
  } = useStockbitAuth();
  const [loginMode, setLoginMode] = useState<LoginMode>("credentials");
  const [user, setUser] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [approvalMessage, setApprovalMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingPlayerId, setRefreshingPlayerId] = useState(false);
  const [retryingApproval, setRetryingApproval] = useState(false);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const approvalRequestInFlightRef = useRef(false);
  const userValue = user ?? auth?.lastUsername ?? "";
  const pendingDevice = auth?.pendingTrustedDevice;
  const nextAttemptLabel = formatNextAttemptLabel(pendingDevice?.nextAttemptTime);

  useEffect(() => {
    if (ready && isAuthenticated) {
      startTransition(() => {
        router.replace(appRoutes.appHome);
      });
    }
  }, [isAuthenticated, ready, router]);

  useEffect(() => {
    if (!pendingDevice?.promptToken) {
      setApprovalMessage(null);
      setCheckingApproval(false);
      return;
    }

    let cancelled = false;

    const pollVerification = async () => {
      if (approvalRequestInFlightRef.current) return;

      approvalRequestInFlightRef.current = true;

      try {
        if (!cancelled) {
          setCheckingApproval(true);
        }

        const result = await checkPendingDeviceVerification();
        if (cancelled) return;

        if (result.status === "error") {
          setError(result.error);
          return;
        }

        if (result.status === "completed") {
          setApprovalMessage("Approval diterima. Mengarahkan ke workspace...");
          return;
        }

        setError(null);
        setApprovalMessage(result.message || "Menunggu approval dari aplikasi Stockbit.");
      } finally {
        approvalRequestInFlightRef.current = false;
        if (!cancelled) {
          setCheckingApproval(false);
        }
      }
    };

    void pollVerification();
    const intervalId = window.setInterval(() => {
      void pollVerification();
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [checkPendingDeviceVerification, pendingDevice?.promptToken]);

  const handleLogin = async () => {
    setSubmitting(true);
    setError(null);
    setApprovalMessage(null);

    try {
      const result = await login({
        user: userValue,
        password,
      });

      if (!result.ok) {
        if (!("newDevice" in result && result.newDevice)) {
          setError(result.error);
        } else if (result.error) {
          setError(result.error);
        } else {
          setApprovalMessage("Prompt approval terkirim. Menunggu approval dari HP.");
        }

        return;
      }

      toast({
        title: "Login berhasil",
        description: "Sesi Stockbit aktif dan siap dipakai di workspace v2.",
        tone: "success",
      });

      startTransition(() => {
        router.replace(appRoutes.appHome);
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTokenLogin = async () => {
    setSubmitting(true);
    setError(null);
    setApprovalMessage(null);

    try {
      const result = await loginWithToken(tokenInput);

      if (!result.ok) {
        setError(result.error || "Validasi login token gagal.");
        return;
      }

      toast({
        title: "Token valid",
        description: "Login token sudah diverifikasi dan sesi berhasil disimpan.",
        tone: "success",
      });

      startTransition(() => {
        router.replace(appRoutes.appHome);
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshPlayerId = async () => {
    setRefreshingPlayerId(true);
    setError(null);
    setApprovalMessage(null);

    try {
      await refreshPlayerId();
      setPassword("");
      toast({
        title: "Player ID diperbarui",
        description: "Identity device baru sudah dibuat. Silakan login ulang.",
        tone: "info",
      });
    } catch (refreshError) {
      setError(
        refreshError instanceof Error ? refreshError.message : "Gagal memperbarui Player ID.",
      );
    } finally {
      setRefreshingPlayerId(false);
    }
  };

  const handleRetryPrompt = async () => {
    setRetryingApproval(true);
    setError(null);

    try {
      const result = await retryPendingLogin();

      if (!result.ok && !("newDevice" in result && result.newDevice)) {
        setError(result.error);
        return;
      }

      setApprovalMessage("Prompt approval baru sedang dikirim ke aplikasi Stockbit.");
      toast({
        title: "Prompt approval dikirim ulang",
        description: "Kami akan lanjut memantau status trusted-device secara otomatis.",
        tone: "info",
      });
    } finally {
      setRetryingApproval(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[color:var(--shell)] px-4 py-8 sm:px-6 sm:py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(82,120,177,0.18),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(20,37,64,0.34),transparent_34%),linear-gradient(180deg,rgba(255,255,255,0.02),rgba(255,255,255,0))]" />
      <div className="relative mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-6xl items-center justify-center">
        <div className="grid w-full gap-6 lg:grid-cols-[1.08fr_0.92fr]">
          <Panel
            tone="shell"
            className="hidden min-h-[620px] overflow-hidden border-white/8 p-8 lg:flex lg:flex-col lg:justify-center"
          >
            <div>
              <LogoLockup />
              <h1 className="mt-4 max-w-xl text-4xl font-semibold tracking-tight text-white">
                Login Stockbit untuk Morfostocks v2.
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-7 text-white/65">
                Kredensial tidak disimpan di server aplikasi ini. Login hanya dipakai untuk
                mendapatkan token Stockbit yang diperlukan untuk grab data dan menjalankan
                websocket.
              </p>
            </div>
          </Panel>

          <Panel className="overflow-hidden border-[color:var(--border-strong)] bg-[color:var(--surface)] p-0 shadow-[0_28px_72px_rgba(4,12,24,0.24)]">
            <div className="border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-6 py-6 sm:px-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="lg:hidden">
                    <LogoLockup compact className="[&_p]:text-[color:var(--foreground)] [&_svg]:text-white" />
                  </div>
                  <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
                    Login
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[color:var(--foreground)]">
                    Masuk ke workspace
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[color:var(--muted-foreground)]">
                    Kredensial tidak disimpan di server aplikasi ini. Login hanya dipakai untuk
                    mendapatkan token Stockbit yang diperlukan untuk grab data dan websocket.
                  </p>
                </div>
                <div className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)] sm:flex">
                  <ShieldCheck className="h-5 w-5" />
                </div>
              </div>
            </div>

            <div className="space-y-5 px-6 py-6 sm:px-7">
              {pendingDevice ? (
                <>
                  <Alert
                    tone="warning"
                    title="Menunggu approval di HP"
                    description={`Prompt approval sudah dikirim ke ${
                      pendingDevice.promptTarget || pendingDevice.deviceName || "device baru"
                    }. Buka aplikasi Stockbit di HP dan approve login tersebut.${
                      nextAttemptLabel ? ` Percobaan berikutnya sekitar ${nextAttemptLabel}.` : ""
                    }`}
                    action={
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRetryPrompt()}
                        disabled={retryingApproval}
                      >
                        {retryingApproval ? (
                          <>
                            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                            Retry
                          </>
                        ) : (
                          "Kirim ulang"
                        )}
                      </Button>
                    }
                  />

                  <Panel className="border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-5 py-4 shadow-none">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]">
                        {checkingApproval ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : (
                          <Smartphone className="h-4 w-4" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-[color:var(--foreground)]">
                          Monitoring approval berjalan otomatis
                        </p>
                        <p className="text-sm leading-6 text-[color:var(--muted-foreground)]">
                          {approvalMessage ||
                            "Kami cek status approval setiap beberapa detik, jadi kamu tidak perlu login ulang manual."}
                        </p>
                      </div>
                    </div>
                  </Panel>

                  {pendingDevice.promptError ? (
                    <Alert
                      tone="error"
                      title="Prompt approval perlu perhatian"
                      description={pendingDevice.promptError}
                    />
                  ) : null}
                </>
              ) : (
                <Tabs
                  value={loginMode}
                  defaultValue="credentials"
                  onValueChange={(value) => {
                    setLoginMode(value as LoginMode);
                    setError(null);
                  }}
                  className="space-y-4"
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="credentials">Username & Password</TabsTrigger>
                    <TabsTrigger value="token">Login Token</TabsTrigger>
                  </TabsList>

                  <TabsContent value="credentials" className="space-y-4">
                    <TextField
                      id="stockbit-user"
                      label="Email / Username"
                      type="text"
                      autoComplete="username"
                      value={userValue}
                      onChange={(event) => setUser(event.target.value)}
                      prefix={<AtSign className="h-4 w-4" />}
                    />
                    <TextField
                      id="stockbit-password"
                      label="Password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void handleLogin();
                        }
                      }}
                      prefix={<KeyRound className="h-4 w-4" />}
                    />
                  </TabsContent>

                  <TabsContent value="token" className="space-y-4">
                    <TextareaField
                      id="stockbit-login-token"
                      label="Paste Stockbit Login Token"
                      value={tokenInput}
                      onChange={(event) => setTokenInput(event.target.value)}
                      prefix={<ShieldEllipsis className="h-4 w-4" />}
                      className="font-mono text-xs leading-6"
                    />
                  </TabsContent>
                </Tabs>
              )}

              {error ? <Alert tone="error" title="Login belum berhasil" description={error} /> : null}

              {!pendingDevice ? (
                <Button
                  type="button"
                  onClick={() => void (loginMode === "token" ? handleTokenLogin() : handleLogin())}
                  disabled={
                    !ready ||
                    submitting ||
                    isRedirecting ||
                    (loginMode === "credentials" ? !userValue.trim() || !password : !tokenInput.trim())
                  }
                  className="w-full"
                  size="lg"
                >
                  {submitting ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      {loginMode === "token" ? "Memvalidasi token..." : "Masuk..."}
                    </>
                  ) : (
                    <>
                      {loginMode === "token" ? "Validasi Token & Masuk" : "Masuk ke Workspace"}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              ) : null}

              <Panel className="border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-5 py-4 shadow-none">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-[color:var(--surface)] text-[color:var(--brand-strong)]">
                    <RefreshCw className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[color:var(--foreground)]">
                      Butuh device identity baru?
                    </p>
                    <p className="mt-1 text-sm leading-6 text-[color:var(--muted-foreground)]">
                      Jika approval device macet, refresh Player ID lalu coba login lagi.
                    </p>
                    <div className="mt-3">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void handleRefreshPlayerId()}
                        disabled={refreshingPlayerId}
                      >
                        {refreshingPlayerId ? (
                          <>
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                            Refreshing...
                          </>
                        ) : (
                          <>
                            <RefreshCw className="h-4 w-4" />
                            Refresh Player ID
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              </Panel>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
