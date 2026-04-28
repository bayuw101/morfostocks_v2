export const appRoutes = {
  landing: "/",
  login: "/login",
  appHome: "/app",
  collectors: "/app/collectors",
  brokerflow: "/app/analysis/brokerflow",
  fundamental: "/app/analysis/fundamental",
  bandarSponsorship: "/app/analysis/bandar-sponsorship",
  netPressure: "/app/analysis/net-pressure",
  orderbook: "/app/analysis/orderbook",
  shareholders: "/app/analysis/shareholders",
  technicalAnalysisBase: "/app/analysis/technical",
  stockAnalysisBase: "/app/analysis/technical",
} as const;

export const indexableRoutes = [appRoutes.landing] as const;

export function getStockAnalysisRoute(symbol: string) {
  return `${appRoutes.technicalAnalysisBase}/${symbol.trim().toUpperCase()}`;
}
