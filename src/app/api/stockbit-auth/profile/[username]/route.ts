import {
  getBearerToken,
  proxyStockbitJsonRequest,
  STOCKBIT_API_BASE,
} from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const authToken = getBearerToken(request);
  const { username: rawUsername } = await params;
  const username = rawUsername.trim();

  if (!authToken) {
    return Response.json(
      {
        message: "Login access token wajib dikirim lewat Authorization header.",
      },
      { status: 401 },
    );
  }

  if (!username) {
    return Response.json(
      {
        message: "Username wajib diisi.",
      },
      { status: 400 },
    );
  }

  return proxyStockbitJsonRequest({
    url: `${STOCKBIT_API_BASE}/user/profile/${encodeURIComponent(username)}`,
    method: "GET",
    authToken,
    timeoutMs: 10_000,
  });
}
