export const appRoutes = {
  landing: "/",
  login: "/login",
  appHome: "/app",
  collectors: "/app/collectors",
  brokerflow: "/app/analysis/brokerflow",
  bandarSponsorship: "/app/analysis/bandar-sponsorship",
  netPressure: "/app/analysis/net-pressure",
  shareholders: "/app/analysis/shareholders",
  stockAnalysisBase: "/app/analysis/stocks",
} as const;

export const indexableRoutes = [appRoutes.landing] as const;

export function getStockAnalysisRoute(symbol: string) {
  return `${appRoutes.stockAnalysisBase}/${symbol.trim().toUpperCase()}`;
}
