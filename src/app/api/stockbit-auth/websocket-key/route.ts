import {
  getBearerToken,
  proxyStockbitJsonRequest,
  STOCKBIT_API_BASE,
} from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authToken = getBearerToken(request);

  if (!authToken) {
    return Response.json(
      {
        message: "Login access token wajib dikirim lewat Authorization header.",
      },
      { status: 401 },
    );
  }

  return proxyStockbitJsonRequest({
    url: `${STOCKBIT_API_BASE}/auth/websocket/key`,
    method: "GET",
    authToken,
    timeoutMs: 8_000,
  });
}
