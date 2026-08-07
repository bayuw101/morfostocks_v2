export interface OrderQueueItem {
  queue: number;
  lot: number;
  open: number;
  brokerCode: string;
  orderTime: string | null;
  status: string;
}

export interface GroupedOrder {
  queue: number;
  lot: number;
  open: number;
  count: number;
  value: number;
  valueFormatted: string;
  orderTime: string | null;
  isDisplayAnomaly: boolean;
  isLargeOrder: boolean;
  brokers: string[];
}

export interface OrderAnalysis {
  totalLot: number;
  totalValue: number;
  avgLot: number;
  largeOrderCount: number;
  displayAnomalyCount: number;
  queuePriorityAgeScore: number;
  largeQueueShare: number;
  displayAnomalyScore: number;
  agedDisplayedLotShare: number;
}

export function formatQueueValue(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`;
  }
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }
  return value.toFixed(0);
}

function getAgeMinutes(orderTime: string | null, now: number) {
  if (!orderTime) {
    return null;
  }

  const timestamp = Date.parse(orderTime);
  if (!Number.isFinite(timestamp)) {
    return null;
  }

  return Math.max(0, (now - timestamp) / 60_000);
}

function groupSimilarOrders(orders: OrderQueueItem[], price: number) {
  const grouped = new Map<string, GroupedOrder>();

  for (const order of orders) {
    if (!order.lot) {
      continue;
    }

    const timeKey = order.orderTime
      ? order.orderTime.substring(0, 19).replace("T", " ")
      : `UNKNOWN_TIME_${order.queue}_${grouped.size}`;
    const key = `${order.lot}-${timeKey}`;
    const existing = grouped.get(key);

    if (existing) {
      existing.count += 1;
      existing.open += order.open || 0;
      if (order.queue && order.queue < existing.queue) {
        existing.queue = order.queue;
      }
      if (order.brokerCode) {
        existing.brokers.push(order.brokerCode);
      }
      continue;
    }

    const value = order.lot * 100 * price;
    grouped.set(key, {
      queue: order.queue || 0,
      lot: order.lot,
      open: order.open || 0,
      count: 1,
      value,
      valueFormatted: formatQueueValue(value),
      orderTime: order.orderTime,
      isDisplayAnomaly: false,
      isLargeOrder: false,
      brokers: order.brokerCode ? [order.brokerCode] : [],
    });
  }

  return Array.from(grouped.values());
}

function calculateAgedDisplayedLotShare(orders: GroupedOrder[], now: number) {
  if (orders.length === 0) {
    return 0;
  }

  const stableLot = orders.reduce((sum, order) => {
    const ageMinutes = getAgeMinutes(order.orderTime, now);
    return ageMinutes !== null && ageMinutes > 5 ? sum + order.lot : sum;
  }, 0);
  const totalLot = orders.reduce((sum, order) => sum + order.lot, 0);

  if (!totalLot) {
    return 0;
  }

  return Math.min(100, Math.round((stableLot / totalLot) * 100));
}

function calculateQueuePriorityAgeScore(orders: GroupedOrder[], now: number) {
  if (orders.length === 0) {
    return 0;
  }

  let score = 0;
  let totalWeight = 0;

  orders.forEach((order, index) => {
    const ageMinutes = getAgeMinutes(order.orderTime, now) ?? 0;
    const weight = order.lot;
    const queueScore = Math.max(0, Math.min(100, 100 - index * 0.5));
    const ageScore = Math.max(0, Math.min(100, ageMinutes * 2));
    const sizeScore = order.isLargeOrder ? 50 : 100;
    const orderScore = queueScore * 0.5 + ageScore * 0.3 + sizeScore * 0.2;

    score += orderScore * weight;
    totalWeight += weight;
  });

  if (!totalWeight) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round(score / totalWeight)));
}

function calculateLargeQueueShare(orders: GroupedOrder[], totalLot: number) {
  if (!totalLot) {
    return 0;
  }

  const largeOrderLot = orders
    .filter((order) => order.isLargeOrder)
    .reduce((sum, order) => sum + order.lot, 0);

  return Math.min(100, Math.round((largeOrderLot / totalLot) * 100));
}

function calculateDisplayAnomalyScore(orders: GroupedOrder[], totalLot: number) {
  if (!totalLot) {
    return 0;
  }

  const anomalyLot = orders
    .filter((order) => order.isDisplayAnomaly)
    .reduce((sum, order) => sum + order.lot, 0);

  const anomalyCount = orders.filter((order) => order.isDisplayAnomaly).length;
  const totalCount = orders.length || 1;
  const volumeScore = (anomalyLot / totalLot) * 100;
  const countScore = (anomalyCount / totalCount) * 100;

  return Math.min(100, Math.round(volumeScore * 0.7 + countScore * 0.3));
}

function detectDisplayAnomalies(orders: GroupedOrder[], analysis: OrderAnalysis, now: number) {
  return orders.map((order) => {
    const ageMinutes = getAgeMinutes(order.orderTime, now);
    const isSafeQueue = order.queue <= 50;
    const isVeryLarge = order.lot > analysis.avgLot * 5;
    const isRecent = ageMinutes !== null && ageMinutes < 3;
    const isVeryRecent = ageMinutes !== null && ageMinutes < 1;
    const isBackOfQueue = order.queue > 50;
    const isRoundNumber = order.lot % 1000 === 0 && order.lot >= 1000;
    const isManyIdentical = order.count > 5;
    const isExtremelyLarge = order.lot > analysis.avgLot * 10;

    const isRecentLargeBackOrder = isVeryLarge && isRecent && isBackOfQueue;
    const isRepeatedRoundPattern = isManyIdentical && isRoundNumber && !isSafeQueue;
    const isRecentExtremeWall = isExtremelyLarge && isVeryRecent && order.queue > 20;

    order.isDisplayAnomaly =
      (isRecentLargeBackOrder || isRepeatedRoundPattern || isRecentExtremeWall) && !isSafeQueue;
    order.isLargeOrder = order.lot > analysis.avgLot * 5;
    return order;
  });
}

export function analyzeOrderQueue(orders: OrderQueueItem[], price: number, now = Date.now()) {
  if (orders.length === 0) {
    return {
      grouped: [],
      analysis: {
        totalLot: 0,
        totalValue: 0,
        avgLot: 0,
        largeOrderCount: 0,
        displayAnomalyCount: 0,
        queuePriorityAgeScore: 0,
        largeQueueShare: 0,
        displayAnomalyScore: 0,
        agedDisplayedLotShare: 0,
      } satisfies OrderAnalysis,
    };
  }

  const totalLot = orders.reduce((sum, order) => sum + order.lot, 0);
  const avgLot = totalLot / orders.length;
  const totalValue = totalLot * 100 * price;

  const analysis: OrderAnalysis = {
    totalLot,
    totalValue,
    avgLot,
    largeOrderCount: 0,
    displayAnomalyCount: 0,
    queuePriorityAgeScore: 0,
    largeQueueShare: 0,
    displayAnomalyScore: 0,
    agedDisplayedLotShare: 0,
  };

  let grouped = groupSimilarOrders(orders, price);
  grouped = detectDisplayAnomalies(grouped, analysis, now);

  const topQueues = grouped.filter((order) => order.queue <= 5).sort((left, right) => left.queue - right.queue);
  const restQueues = grouped.filter((order) => order.queue > 5).sort((left, right) => right.lot - left.lot);
  grouped = [...topQueues, ...restQueues];

  analysis.largeOrderCount = grouped.filter((order) => order.isLargeOrder).length;
  analysis.displayAnomalyCount = grouped.filter((order) => order.isDisplayAnomaly).length;
  analysis.queuePriorityAgeScore = calculateQueuePriorityAgeScore(grouped, now);
  analysis.largeQueueShare = calculateLargeQueueShare(grouped, totalLot);
  analysis.displayAnomalyScore = calculateDisplayAnomalyScore(grouped, totalLot);
  analysis.agedDisplayedLotShare = calculateAgedDisplayedLotShare(grouped, now);

  return { grouped, analysis };
}
