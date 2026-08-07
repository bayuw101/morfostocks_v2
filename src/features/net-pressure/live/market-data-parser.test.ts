import { describe, expect, it } from "vitest";
import { MarketDataParser } from "@/features/net-pressure/live/market-data-parser";
import { StockbitProto } from "@/features/net-pressure/live/stockbit-proto";

const BRMS_BID_FRAME_HEX =
  "5288060a0442524d5312b005234f7c42524d537c4249447c3539303b3235363b323839303330307c3538353b38393b343336323930307c3538303b3137333b363239363630307c3537353b3137323b393137313830307c3537303b3435303b373133313130307c3536353b313039373b31363034343930307c3536303b3531303b31303132393130307c3535353b3437323b363737323630307c3535303b3632363b31343135393530307c3534353b3332393b333739303730307c3534303b3437393b31353231353630307c3533353b3337363b373436313630307c3533303b3835363b32343131393130307c3532353b3138383b333639383730307c3532303b3235323b343738373430307c3531353b3137333b333432353830307c3531303b3237303b31373234373430307c3530353b3139353b31383039373930307c3530303b3338363b31353336343530307c3439383b38303b313433393930307c3439363b38313b323434393730307c3439343b39313b3333383830307c3439323b34313b3537343530307c3439303b38383b313336373230307c3438383b32363b35363230307c3438363b33303b3633333430307c3438343b31373b33333230307c3438323b32373b3134333530307c3438303b39333b323139333130307c3437383b32323b3734363530307c3437363b33323b313436343930307c3437343b32303b3133353230307c3437323b33313b3434383330307c3437303b36393b3833363530307c3436383b31313b3330353630307c3436363b31313b32333730307c3436343b32303b3135313030307c3436323b31323b31313630307c3436303b35313b323731353630307c3435383b31303b33393030307c3435363b31353b3336303630307c3435343b32303b313131393830307c3435323b37303b353732393130307c313738343031313035312d383331372632313334383434303018e2950720cf0c2a1f323032362d30372d31345431333a33373a33312e35313339352b30373a303040014a23323032362d30372d31345431333a33373a33312e3531343838343135392b30373a3030";

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function concatBytes(...parts: Uint8Array[]) {
  return new Uint8Array(parts.flatMap((part) => Array.from(part)));
}

function encodeVarint(value: number) {
  const bytes: number[] = [];
  let current = value;
  do {
    bytes.push((current & 0x7f) | (current >= 0x80 ? 0x80 : 0));
    current >>>= 7;
  } while (current > 0);
  return new Uint8Array(bytes);
}

function encodeBytes(fieldNumber: number, value: Uint8Array) {
  return concatBytes(encodeVarint((fieldNumber << 3) | 2), encodeVarint(value.length), value);
}

function encodeDouble(fieldNumber: number, value: number) {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value, true);
  return concatBytes(encodeVarint((fieldNumber << 3) | 1), bytes);
}

function buildTradeFrame(symbol: string | null, fallback: Uint8Array) {
  const trade = concatBytes(
    encodeBytes(2, fallback),
    ...(symbol ? [encodeBytes(1, new TextEncoder().encode(symbol))] : []),
    encodeDouble(3, 9100),
    encodeDouble(4, 2500),
    encodeVarint((5 << 3) | 0),
    encodeVarint(1),
  );
  return encodeBytes(8, encodeBytes(1, trade));
}

describe("MarketDataParser", () => {
  it("parses running trade frames for equity and extended instruments", () => {
    for (const symbol of ["BBCA", "BNBR-R", "HUMI-W", "INET-W2"]) {
      expect(MarketDataParser.parse(`#T|${symbol}|9100|2500|1`)).toMatchObject({
        symbol,
        type: "TRADE",
        side: "BUY",
        price: 9100,
        volume: 2500,
      });
    }
  });

  it("parses orderbook depth frames", () => {
    const parsed = MarketDataParser.parse("#O|BBRI|BID|4050;11;15000|4040;7;8200");

    expect(parsed).toMatchObject({
      symbol: "BBRI",
      type: "DEPTH",
      side: "BID",
      levels: [
        { price: 4050, orders: 11, volume: 15000 },
        { price: 4040, orders: 7, volume: 8200 },
      ],
      calculatedTotalOrders: 18,
      calculatedTotalVolume: 23200,
    });
  });

  it("rejects malformed trade and depth symbols", () => {
    expect(MarketDataParser.parse("#T|\b����˔�2|9100|2500|1")).toBeNull();
    expect(MarketDataParser.parse("#T|bbca|9100|2500|1")).toBeNull();
    expect(MarketDataParser.parse("#O|TOOLONGNAME|BID|4050;11;15000")).toBeNull();
  });

  it("does not promote nested protobuf bytes to a trade symbol", () => {
    const nestedBinary = new Uint8Array([0x08, 0xff, 0xff, 0xff, 0x06, 0x10, 0xcb, 0x94, 0x02]);
    const [decoded] = StockbitProto.decodeMarketData(buildTradeFrame("BBCA", nestedBinary));

    expect(decoded).toMatchObject({
      symbol: "BBCA",
      data: "#T|BBCA|9100|2500|1",
    });
    expect(MarketDataParser.parse(decoded.data ?? "")).toMatchObject({
      symbol: "BBCA",
      type: "TRADE",
    });

    const [withoutSymbol] = StockbitProto.decodeMarketData(buildTradeFrame(null, nestedBinary));
    expect(withoutSymbol.symbol).toBeUndefined();
    expect(withoutSymbol.data).toBeUndefined();
  });

  it("decodes the BRMS protobuf envelope and verifies depth aggregates", () => {
    const [decoded] = StockbitProto.decodeMarketData(hexToBytes(BRMS_BID_FRAME_HEX), {
      includeRawPayloadHex: true,
    });

    expect(decoded).toMatchObject({
      symbol: "BRMS",
      sourceTimestampRaw: "2026-07-14T13:37:31.51395+07:00",
      serverTimestampRaw: "2026-07-14T13:37:31.514884159+07:00",
      metadataField3: 117474,
      metadataField4: 1615,
      metadataField8: 1,
      envelopeField: 10,
      rawPayloadHex: BRMS_BID_FRAME_HEX,
    });

    const parsed = MarketDataParser.parse(decoded.data ?? "", {
      sourceTimestampRaw: decoded.sourceTimestampRaw,
      serverTimestampRaw: decoded.serverTimestampRaw,
      receivedAt: Date.parse("2026-07-14T06:37:32.000Z"),
    });

    expect(parsed).toMatchObject({
      symbol: "BRMS",
      type: "DEPTH",
      side: "BID",
      sourceTimestampRaw: "2026-07-14T13:37:31.51395+07:00",
      serverTimestampRaw: "2026-07-14T13:37:31.514884159+07:00",
      declaredTotalOrders: 8317,
      declaredTotalVolume: 213484400,
      calculatedTotalOrders: 8317,
      calculatedTotalVolume: 213484400,
      aggregateConsistent: true,
      snapshotIdentifierRaw: "1784011051",
    });

    expect(parsed?.type === "DEPTH" ? parsed.levels : []).toHaveLength(43);
    expect(parsed?.type === "DEPTH" ? parsed.levels[0] : null).toEqual({
      price: 590,
      orders: 256,
      volume: 2890300,
    });
  });

  it("marks mismatched trailers explicitly", () => {
    const parsed = MarketDataParser.parse("#O|BBRI|OFFER|4060;4;10000|snapshot-3&999");

    expect(parsed).toMatchObject({
      type: "DEPTH",
      calculatedTotalOrders: 4,
      calculatedTotalVolume: 10000,
      declaredTotalOrders: 3,
      declaredTotalVolume: 999,
      aggregateConsistent: false,
      snapshotIdentifierRaw: "snapshot",
    });
  });

  it("uses source time before receipt time and does not fabricate invalid source time", () => {
    const receivedAt = Date.parse("2026-07-14T06:40:00.000Z");
    const parsed = MarketDataParser.parse("#O|BRMS|BID|590;1;100", {
      sourceTimestampRaw: "invalid",
      receivedAt,
    });

    expect(parsed?.timestamp).toBe(receivedAt);
    expect(parsed?.sourceTimestampRaw).toBe("invalid");
  });
});
