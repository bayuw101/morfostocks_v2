# 05 — Scoring Profiles

There is no universal best stock. The neuron should rank stocks by profile.

## Base Score

```txt
NeuralStockScore =
  0.35 FastFlowScore
+ 0.25 PriceActionScore
+ 0.15 LiquidityScore
+ 0.10 SectorRotationScore
+ 0.10 FundamentalQualityScore
+ 0.05 OwnershipConvictionScore
- RiskPenalty
```

Ownership is intentionally low direct weight because it is monthly. It can still boost confidence or reduce risk when aligned.

## Profiles

### Momentum

```txt
FastFlowScore: 0.40
PriceActionScore: 0.35
LiquidityScore: 0.15
SectorRotationScore: 0.10
OwnershipConvictionScore: 0.00-0.05 context only
```

Best for short-term setups and breakouts.

### Smart Money

```txt
BrokerFlowScore: 0.35
NetPressureScore: 0.25
PriceActionScore: 0.15
OwnershipConvictionScore: 0.15
LiquidityScore: 0.10
```

Best for accumulation detection.

### Swing Setup

```txt
PriceActionScore: 0.35
BrokerFlowScore: 0.30
VolumeScore: 0.20
RiskControlScore: 0.15
```

Best for 1–20 day trades.

### Quality Compounder

```txt
FundamentalQualityScore: 0.40
PriceTrendScore: 0.20
OwnershipStabilityScore: 0.15
LiquidityScore: 0.10
BrokerFlowScore: 0.10
SectorScore: 0.05
```

Best for longer-term candidates.

### Dividend

```txt
DividendScore: 0.35
FundamentalQualityScore: 0.25
ValuationScore: 0.15
OwnershipStabilityScore: 0.10
LiquidityScore: 0.10
PriceRiskScore: 0.05
```

Best for income profile.

## Confidence

Confidence should be separate from score.

Confidence increases when:

- multiple independent data layers agree
- signal is fresh
- liquidity is sufficient
- historical behavior supports the setup
- no major contradictory risk

Confidence decreases when:

- data is stale
- source data incomplete
- signal comes from only one layer
- liquidity is thin
- recent distribution/holder exit contradicts bullish setup
