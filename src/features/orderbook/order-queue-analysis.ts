export interface OrderQueueItem {
  queue: number;
  lot: number;
  open: number;
  brokerCode: string;
  orderTime: string;
  status: string;
}

export interface GroupedOrder {
  queue: number;
  lot: number;
  open: number;
  count: number;
  value: number;
  valueFormatted: string;
  orderTime: string;
  isFake: boolean;
  isJumbo: boolean;
  brokers: string[];
}

export interface OrderAnalysis {
  totalLot: number;
  totalValue: number;
  avgLot: number;
  jumboCount: number;
  fakeCount: number;
  hakiScore: number;
  smartMoneyFlow: number;
  spoofingIndex: number;
  queueStability: number;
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

function groupSimilarOrders(orders: OrderQueueItem[], price: number) {
  const grouped = new Map<string, GroupedOrder>();

  for (const order of orders) {
    if (!order.orderTime || !order.lot) {
      continue;
    }

    const timeKey = order.orderTime.substring(0, 19).replace("T", " ");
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
      isFake: false,
      isJumbo: false,
      brokers: order.brokerCode ? [order.brokerCode] : [],
    });
  }

  return Array.from(grouped.values());
}

function calculateQueueStability(orders: GroupedOrder[]) {
  if (orders.length === 0) {
    return 0;
  }

  const now = Date.now();
  const stableLot = orders.reduce((sum, order) => {
    const ageMinutes = (now - new Date(order.orderTime).getTime()) / 60_000;
    return ageMinutes > 5 ? sum + order.lot : sum;
  }, 0);
  const totalLot = orders.reduce((sum, order) => sum + order.lot, 0);

  if (!totalLot) {
    return 0;
  }

  return Math.min(100, Math.round((stableLot / totalLot) * 100));
}

function calculateHakiHaka(orders: GroupedOrder[]) {
  if (orders.length === 0) {
    return 0;
  }

  const now = Date.now();
  let score = 0;
  let totalWeight = 0;

  orders.forEach((order, index) => {
    const ageMinutes = Math.max(0, (now - new Date(order.orderTime).getTime()) / 60_000);
    const weight = order.lot;
    const queueScore = Math.max(0, Math.min(100, 100 - index * 0.5));
    const ageScore = Math.max(0, Math.min(100, ageMinutes * 2));
    const sizeScore = order.isJumbo ? 50 : 100;
    const orderScore = queueScore * 0.5 + ageScore * 0.3 + sizeScore * 0.2;

    score += orderScore * weight;
    totalWeight += weight;
  });

  if (!totalWeight) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round(score / totalWeight)));
}

function calculateSmartMoneyFlow(orders: GroupedOrder[], totalLot: number) {
  if (!totalLot) {
    return 0;
  }

  const jumboLot = orders
    .filter((order) => order.isJumbo)
    .reduce((sum, order) => sum + order.lot, 0);

  return Math.min(100, Math.round((jumboLot / totalLot) * 100));
}

function calculateSpoofingIndex(orders: GroupedOrder[], totalLot: number) {
  if (!totalLot) {
    return 0;
  }

  const fakeLot = orders
    .filter((order) => order.isFake)
    .reduce((sum, order) => sum + order.lot, 0);

  const fakeCount = orders.filter((order) => order.isFake).length;
  const totalCount = orders.length || 1;
  const volumeScore = (fakeLot / totalLot) * 100;
  const countScore = (fakeCount / totalCount) * 100;

  return Math.min(100, Math.round(volumeScore * 0.7 + countScore * 0.3));
}

function detectFakeOrders(orders: GroupedOrder[], analysis: OrderAnalysis) {
  const now = Date.now();

  return orders.map((order) => {
    const ageMinutes = (now - new Date(order.orderTime).getTime()) / 60_000;
    const isSafeQueue = order.queue <= 50;
    const isVeryLarge = order.lot > analysis.avgLot * 5;
    const isRecent = ageMinutes < 3;
    const isVeryRecent = ageMinutes < 1;
    const isBackOfQueue = order.queue > 50;
    const isRoundNumber = order.lot % 1000 === 0 && order.lot >= 1000;
    const isManyIdentical = order.count > 5;
    const isExtremelyLarge = order.lot > analysis.avgLot * 10;

    const isSuspiciousBackOrder = isVeryLarge && isRecent && isBackOfQueue;
    const isManipulativePattern = isManyIdentical && isRoundNumber && !isSafeQueue;
    const isFakeWall = isExtremelyLarge && isVeryRecent && order.queue > 20;

    order.isFake = (isSuspiciousBackOrder || isManipulativePattern || isFakeWall) && !isSafeQueue;
    order.isJumbo = order.lot > analysis.avgLot * 5;
    return order;
  });
}

export function analyzeOrderQueue(orders: OrderQueueItem[], price: number) {
  if (orders.length === 0) {
    return {
      grouped: [],
      analysis: {
        totalLot: 0,
        totalValue: 0,
        avgLot: 0,
        jumboCount: 0,
        fakeCount: 0,
        hakiScore: 0,
        smartMoneyFlow: 0,
        spoofingIndex: 0,
        queueStability: 0,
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
    jumboCount: 0,
    fakeCount: 0,
    hakiScore: 0,
    smartMoneyFlow: 0,
    spoofingIndex: 0,
    queueStability: 0,
  };

  let grouped = groupSimilarOrders(orders, price);
  grouped = detectFakeOrders(grouped, analysis);

  const topQueues = grouped.filter((order) => order.queue <= 5).sort((left, right) => left.queue - right.queue);
  const restQueues = grouped.filter((order) => order.queue > 5).sort((left, right) => right.lot - left.lot);
  grouped = [...topQueues, ...restQueues];

  analysis.jumboCount = grouped.filter((order) => order.isJumbo).length;
  analysis.fakeCount = grouped.filter((order) => order.isFake).length;
  analysis.hakiScore = calculateHakiHaka(grouped);
  analysis.smartMoneyFlow = calculateSmartMoneyFlow(grouped, totalLot);
  analysis.spoofingIndex = calculateSpoofingIndex(grouped, totalLot);
  analysis.queueStability = calculateQueueStability(grouped);

  return { grouped, analysis };
}
