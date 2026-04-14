function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

const OWNERSHIP_IGNORED_NAME_TOKENS = new Set([
  "PT",
  "TBK",
  "PERSERO",
  "PERSEROAN",
  "PERUSAHAAN",
  "DR",
  "DRA",
  "DRS",
  "IR",
  "H",
  "HJ",
]);

function getOwnershipInvestorTokens(value: string) {
  const asciiLike = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");

  const tokenSource = asciiLike
    .replace(/[^\p{L}\s]+/gu, " ")
    .toUpperCase();

  const tokens = normalizeWhitespace(tokenSource)
    .split(" ")
    .filter(Boolean);

  return {
    asciiLike,
    tokens,
  };
}

export function buildOwnershipInvestorDisplayName(value: string) {
  const { asciiLike, tokens } = getOwnershipInvestorTokens(value);
  const filteredTokens = tokens.filter((token) => !OWNERSHIP_IGNORED_NAME_TOKENS.has(token));

  if (filteredTokens.length >= 2) {
    return filteredTokens.join(" ");
  }

  if (tokens.length > 0) {
    return tokens.join(" ");
  }

  return normalizeWhitespace(asciiLike).toUpperCase();
}

export function normalizeOwnershipInvestorName(value: string) {
  return buildOwnershipInvestorDisplayName(value);
}

export function buildOwnershipInvestorNameKey(value: string) {
  const { asciiLike, tokens } = getOwnershipInvestorTokens(value);

  const filteredTokens = tokens
    .filter((token) => !OWNERSHIP_IGNORED_NAME_TOKENS.has(token))
    .sort((left, right) => left.localeCompare(right));

  const selectedTokens =
    filteredTokens.length >= 2
      ? filteredTokens
      : [...tokens].sort((left, right) => left.localeCompare(right));

  if (selectedTokens.length === 0) {
    return normalizeWhitespace(asciiLike).toUpperCase();
  }

  return selectedTokens.join(" ");
}

export function buildOwnershipHolderKey(stockSymbol: string, investorName: string) {
  return `${stockSymbol.trim().toUpperCase()}_|_${buildOwnershipInvestorNameKey(investorName)}`;
}
