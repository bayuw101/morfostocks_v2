import { getBearerToken, STOCKBIT_API_BASE } from "@/lib/stockbit-auth-server";
import {
  analyzeOrderQueue,
  type OrderQueueItem,
} from "@/features/orderbook/order-queue-analysis";

export const dynamic = "force-dynamic";

const STOCKBIT_REQUEST_HEADERS = {
  Accept: "application/json, text/plain, */*",
  Referer: "https://stockbit.com/",
  Origin: "https://stockbit.com",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
};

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

  const { searchParams } = new URL(request.url);
  const symbol = (searchParams.get("symbol") ?? "").trim().toUpperCase();
  const actionType =
    searchParams.get("actionType") === "ACTION_TYPE_SELL"
      ? "ACTION_TYPE_SELL"
      : "ACTION_TYPE_BUY";
  const price = Number(searchParams.get("price") ?? 0);
  const limit = searchParams.get("limit") || "100";

  if (!/^[A-Z]{4}$/.test(symbol) || !Number.isFinite(price) || price <= 0) {
    return Response.json(
      {
        message: "symbol dan price wajib valid.",
      },
      { status: 400 },
    );
  }

  const url = new URL(`${STOCKBIT_API_BASE}/order-trade/order-queue`);
  url.searchParams.set("stock_code", symbol);
  url.searchParams.set("action_type", actionType);
  url.searchParams.set("board_type", "BOARD_TYPE_REGULAR");
  url.searchParams.set("order_status", "ORDER_STATUS_OPEN");
  url.searchParams.set("limit", limit);
  url.searchParams.set("price", String(price));
  url.searchParams.set("sort_by", "SORT_BY_LOT");
  url.searchParams.set("sort_direction", "SORT_DIRECTION_DESC");

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
      headers: {
        ...STOCKBIT_REQUEST_HEADERS,
        Authorization: `Bearer ${authToken}`,
      },
    });

    const payload = (await response.json().catch(() => null)) as
      | {
          message?: string;
          data?: {
            orders?: Array<Record<string, unknown>>;
            is_open_market?: boolean;
          };
        }
      | null;

    if (!response.ok) {
      return Response.json(
        {
          message: payload?.message || `Order queue request failed with status ${response.status}.`,
        },
        { status: response.status },
      );
    }

    const rawOrders = Array.isArray(payload?.data?.orders) ? payload.data.orders : [];
    const mappedOrders: OrderQueueItem[] = rawOrders
      .map((order) => {
        const exchangeOrderNumber =
          order.exchange_order_number && typeof order.exchange_order_number === "object"
            ? order.exchange_order_number
            : null;
        const formattedExchangeOrderNumber =
          exchangeOrderNumber && "formatted" in exchangeOrderNumber
            ? exchangeOrderNumber.formatted
            : undefined;

        return {
          queue: Number(order.queue_number || order.queue_num || order.queue || 0) || 0,
          lot: Number(order.lot || order.open || 0) || 0,
          open: Number(order.open || 0) || 0,
          brokerCode: String(
            order.broker_code || formattedExchangeOrderNumber || order.exchange_order_number || "UNKNOWN",
          ),
          orderTime: order.time || order.order_time || order.created_at
            ? String(order.time || order.order_time || order.created_at)
            : null,
          status: String(order.status || "OPEN"),
        };
      })
      .filter((order) => order.lot > 0);

    const { grouped, analysis } = analyzeOrderQueue(mappedOrders, price);

    return Response.json({
      success: true,
      symbol,
      price,
      actionType,
      rawCount: rawOrders.length,
      validCount: mappedOrders.length,
      isOpenMarket: payload?.data?.is_open_market ?? true,
      orders: grouped,
      analysis,
    });
  } catch (error) {
    return Response.json(
      {
        message: error instanceof Error ? error.message : "Order queue request failed.",
      },
      { status: 500 },
    );
  }
}
