const LIVE_MARKET_SYMBOL = /^(?=.{4,10}$)[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)?$/;

export function isLiveMarketSymbol(value: string | undefined): value is string {
  return Boolean(value && LIVE_MARKET_SYMBOL.test(value));
}
