import { proxyStockbitJsonRequest, STOCKBIT_API_BASE } from "@/lib/stockbit-auth-server";

export async function POST(request: Request) {
  const body = await request.json();

  return proxyStockbitJsonRequest({
    url: `${STOCKBIT_API_BASE}/login/v4/new-device/prompt/verify`,
    method: "POST",
    body,
  });
}
