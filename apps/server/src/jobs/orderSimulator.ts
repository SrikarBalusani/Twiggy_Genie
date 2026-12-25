import { OrderModel } from '../db/models/Order.js';
import { advanceOrderStatus } from '../commerce/order.service.js';
import { logger } from '../utils/logger.js';

let simulatorTimer: NodeJS.Timeout | null = null;

const TRANSITION_THRESHOLDS_MS: Array<{ from: string; to: 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED'; afterMs: number }> = [
  { from: 'PLACED', to: 'ACCEPTED', afterMs: 15_000 },
  { from: 'ACCEPTED', to: 'PREPARING', afterMs: 30_000 },
  { from: 'PREPARING', to: 'OUT_FOR_DELIVERY', afterMs: 50_000 },
  { from: 'OUT_FOR_DELIVERY', to: 'DELIVERED', afterMs: 75_000 },
];

export async function tickOrderSimulator(): Promise<void> {
  const activeOrders = await OrderModel.find({
    status: { $in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] },
  })
    .limit(100)
    .lean();

  const now = Date.now();
  for (const order of activeOrders) {
    const rule = TRANSITION_THRESHOLDS_MS.find((r) => r.from === order.status);
    if (!rule) continue;
    const elapsed = now - new Date(order.placed_at).getTime();
    if (elapsed >= rule.afterMs) {
      try {
        await advanceOrderStatus(order.order_id, rule.to);
      } catch (err) {
        logger.warn('Order simulator transition skipped', {
          order_id: order.order_id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}

export function startOrderSimulator(intervalMs = 10_000): void {
  if (simulatorTimer) return;
  simulatorTimer = setInterval(() => {
    void tickOrderSimulator().catch((err) => {
      logger.error('Order simulator tick failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, intervalMs);
  simulatorTimer.unref();
  logger.info('Order lifecycle simulator started', { intervalMs });
}

export function stopOrderSimulator(): void {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}
