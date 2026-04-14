import { proxyStockbitJsonRequest, STOCKBIT_API_BASE } from "@/lib/stockbit-auth-server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  if (!token) {
    return Response.json(
      {
        message: "Prompt token wajib diisi.",
      },
      { status: 400 },
    );
  }

  return proxyStockbitJsonRequest({
    url: `${STOCKBIT_API_BASE}/mfa/v1/prompt/verified/result?token=${encodeURIComponent(token)}`,
    method: "GET",
  });
}
