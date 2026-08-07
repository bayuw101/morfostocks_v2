import { isLiveMarketSymbol } from "@/features/net-pressure/live/market-symbol";

class BinaryReader {
  private offset = 0;
  private view: DataView;

  constructor(buffer: Uint8Array) {
    this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }

  isAtEnd() {
    return this.offset >= this.view.byteLength;
  }

  readTag() {
    const tag = this.readVarint();
    return {
      fieldNumber: Math.floor(tag / 8),
      wireType: tag % 8,
    };
  }

  readVarint(): number {
    let value = 0;
    let multiplier = 1;

    while (true) {
      if (this.offset >= this.view.byteLength) {
        throw new Error("Unexpected end of protobuf buffer.");
      }

      const byte = this.view.getUint8(this.offset++);
      value += (byte & 0x7f) * multiplier;

      if ((byte & 0x80) === 0) {
        if (!Number.isSafeInteger(value)) {
          throw new Error("Protobuf varint exceeds JavaScript safe integer range.");
        }
        break;
      }

      multiplier *= 128;
      if (!Number.isSafeInteger(multiplier)) {
        throw new Error("Protobuf varint exceeds JavaScript safe integer range.");
      }
    }

    return value;
  }

  readBytes() {
    const length = this.readVarint();

    if (this.offset + length > this.view.byteLength) {
      throw new Error("Invalid protobuf length.");
    }

    const bytes = new Uint8Array(this.view.buffer, this.view.byteOffset + this.offset, length);
    this.offset += length;
    return bytes;
  }

  readFixed64() {
    if (this.offset + 8 > this.view.byteLength) {
      throw new Error("Invalid fixed64 field.");
    }

    const bytes = new Uint8Array(this.view.buffer, this.view.byteOffset + this.offset, 8);
    this.offset += 8;
    return bytes;
  }

  skipType(wireType: number) {
    if (wireType === 0) {
      this.readVarint();
      return;
    }

    if (wireType === 1) {
      this.offset += 8;
      return;
    }

    if (wireType === 2) {
      const length = this.readVarint();
      this.offset += length;
      return;
    }

    if (wireType === 5) {
      this.offset += 4;
    }
  }
}

class BinaryWriter {
  private buffer: number[] = [];

  private writeVarint(value: number) {
    let current = value >>> 0;

    while (current >= 0x80) {
      this.buffer.push((current & 0x7f) | 0x80);
      current >>>= 7;
    }

    this.buffer.push(current);
  }

  writeBytes(fieldNumber: number, bytes: Uint8Array) {
    this.writeVarint((fieldNumber << 3) | 2);
    this.writeVarint(bytes.length);
    this.buffer.push(...bytes);
  }

  writeString(fieldNumber: number, value: string) {
    const bytes = new TextEncoder().encode(value);
    this.writeBytes(fieldNumber, bytes);
  }

  getResult() {
    return new Uint8Array(this.buffer);
  }
}

export type DecodedMarketDataRow = {
  symbol?: string;
  data?: string;
  sourceTimestampRaw?: string;
  serverTimestampRaw?: string;
  metadataField3?: number;
  metadataField4?: number;
  metadataField8?: number;
  envelopeField?: 8 | 9 | 10;
  rawPayloadHex?: string;
};

type DecodedRow = DecodedMarketDataRow & {
  price?: number;
  volume?: number;
  sideVal?: number;
};

type DecodeOptions = {
  includeRawPayloadHex?: boolean;
};

function readDouble(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getFloat64(0, true);
}

function bytesToHex(bytes: Uint8Array) {
  let output = "";
  for (const byte of bytes) {
    output += byte.toString(16).padStart(2, "0");
  }
  return output;
}

export const StockbitProto = {
  encodeAuth(userId: string, sessionKey: string, token: string) {
    const writer = new BinaryWriter();
    writer.writeString(1, userId);
    writer.writeString(3, sessionKey);
    writer.writeString(5, token);
    return writer.getResult();
  },

  encodeBaseAuth(userId: string, sessionKey: string, token: string) {
    const writer = new BinaryWriter();
    writer.writeString(1, userId);
    writer.writeBytes(2, new Uint8Array(0));
    writer.writeString(3, sessionKey);
    writer.writeString(5, token);
    return writer.getResult();
  },

  encodeNamedChannel(userId: string, channelName: string, sessionKey: string, token: string) {
    const writer = new BinaryWriter();
    writer.writeString(1, userId);

    const nestedWriter = new BinaryWriter();
    nestedWriter.writeString(6, channelName);

    writer.writeBytes(2, nestedWriter.getResult());
    writer.writeString(3, sessionKey);
    writer.writeString(5, token);
    return writer.getResult();
  },

  encodePing() {
    const writer = new BinaryWriter();
    const nestedWriter = new BinaryWriter();
    nestedWriter.writeString(1, "ping");
    writer.writeBytes(4, nestedWriter.getResult());
    return writer.getResult();
  },

  encodeRunningTrade(userId: string, symbols: string | string[] | null, sessionKey: string, token: string) {
    const writer = new BinaryWriter();
    writer.writeString(1, userId);

    const nestedWriter = new BinaryWriter();
    const symbolList = Array.isArray(symbols)
      ? symbols
      : symbols && symbols !== "*"
        ? symbols.split(",").map((entry) => entry.trim().toUpperCase()).filter(Boolean)
        : [];

    if (symbolList.length === 0) {
      nestedWriter.writeString(5, "*");
    } else {
      nestedWriter.writeString(5, "*");

      for (const symbol of symbolList) {
        nestedWriter.writeString(6, symbol);
      }
    }

    writer.writeBytes(2, nestedWriter.getResult());
    writer.writeString(3, sessionKey);
    writer.writeString(5, token);
    return writer.getResult();
  },

  encodeOrderbook(userId: string, symbols: string[], sessionKey: string, token: string) {
    const writer = new BinaryWriter();
    writer.writeString(1, userId);

    const nestedWriter = new BinaryWriter();
    const symbolList = Array.from(
      new Set(
        symbols
          .map((symbol) => symbol.trim().toUpperCase())
          .filter(Boolean),
      ),
    );

    for (const symbol of symbolList) {
      nestedWriter.writeString(2, symbol);
    }

    for (const symbol of symbolList) {
      nestedWriter.writeString(6, symbol);
    }

    for (const symbol of symbolList) {
      nestedWriter.writeString(7, symbol);
    }

    for (const symbol of symbolList) {
      nestedWriter.writeString(9, symbol);
    }

    writer.writeBytes(2, nestedWriter.getResult());
    writer.writeString(3, sessionKey);
    writer.writeString(5, token);
    return writer.getResult();
  },

  decodeMarketData(buffer: Uint8Array, options: DecodeOptions = {}): DecodedMarketDataRow[] {
    const rows: DecodedRow[] = [];
    const reader = new BinaryReader(buffer);
    const rawPayloadHex = options.includeRawPayloadHex ? bytesToHex(buffer) : undefined;
    const decoder = new TextDecoder();

    function createRow(envelopeField?: 8 | 9 | 10) {
      const row: DecodedRow = { envelopeField, rawPayloadHex };
      rows.push(row);
      return row;
    }

    function parse(targetReader: BinaryReader, context: "root" | "batch" | "trade" | "envelope", current: DecodedRow | null) {
      while (!targetReader.isAtEnd()) {
        const tag = targetReader.readTag();

        if (tag.wireType === 2) {
          const bytes = targetReader.readBytes();

          if (context === "root" && tag.fieldNumber === 8) {
            parse(new BinaryReader(bytes), "batch", null);
            continue;
          }

          if (context === "root" && (tag.fieldNumber === 9 || tag.fieldNumber === 10)) {
            const envelopeField = tag.fieldNumber as 9 | 10;
            parse(new BinaryReader(bytes), "envelope", createRow(envelopeField));
            continue;
          }

          if (context === "batch" && tag.fieldNumber === 1) {
            parse(new BinaryReader(bytes), "trade", createRow(8));
            continue;
          }

          const value = decoder.decode(bytes);
          if (!current) {
            continue;
          }

          if (context === "envelope") {
            if (tag.fieldNumber === 1 && isLiveMarketSymbol(value)) current.symbol = value;
            else if (tag.fieldNumber === 2 && value.startsWith("#")) current.data = value;
            else if (tag.fieldNumber === 5) current.sourceTimestampRaw = value;
            else if (tag.fieldNumber === 9) current.serverTimestampRaw = value;
            continue;
          }

          if (context === "trade") {
            if (tag.fieldNumber === 1 && isLiveMarketSymbol(value)) current.symbol = value;
            else if (tag.fieldNumber === 2) {
              if (value.startsWith("#")) current.data = value;
              else if (!current.symbol && isLiveMarketSymbol(value)) current.symbol = value;
            }
          }
          continue;
        }

        if (tag.wireType === 1) {
          const bytes = targetReader.readFixed64();
          const value = readDouble(bytes);

          if (current) {
            if (context === "trade") {
              if (tag.fieldNumber === 3) current.price = value;
              if (tag.fieldNumber === 4) current.volume = value;
            } else if (context === "envelope") {
              if (tag.fieldNumber === 2 || tag.fieldNumber === 3) current.price = value;
              if (tag.fieldNumber === 4) current.volume = value;
            }
          }
          continue;
        }

        if (tag.wireType === 0) {
          const value = targetReader.readVarint();
          if (current) {
            if (tag.fieldNumber === 3) current.metadataField3 = value;
            else if (tag.fieldNumber === 4) current.metadataField4 = value;
            else if (tag.fieldNumber === 8) current.metadataField8 = value;
            else if (tag.fieldNumber === 5) current.sideVal = value;
          }
          continue;
        }

        targetReader.skipType(tag.wireType);
      }
    }

    parse(reader, "root", null);

    return rows.map((row) => {
      const data = row.symbol && (row.price || 0) > 0 && !row.data
        ? `#T|${row.symbol}|${row.price}|${row.volume || 0}|${row.sideVal || 0}`
        : row.data;

      return {
        symbol: row.symbol,
        data,
        sourceTimestampRaw: row.sourceTimestampRaw,
        serverTimestampRaw: row.serverTimestampRaw,
        metadataField3: row.metadataField3,
        metadataField4: row.metadataField4,
        metadataField8: row.metadataField8,
        envelopeField: row.envelopeField,
        rawPayloadHex: row.rawPayloadHex,
      };
    });
  },
};
