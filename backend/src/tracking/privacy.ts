/**
 * Tracking privacy helpers — public-safe order masking.
 *
 * Author: FireFlyDeveloper
 * Last touched: 2026-07-17
 */

import type { Order } from '../orders/store.js';

export interface PublicTrackingOrder {
  referenceNumber: string;
  deliveryDate: string;
  orderStatus: Order['orderStatus'];
  paymentStatus: Order['paymentStatus'];
  total: number;
  paidAmount: number;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}

export function toPublicTrackingOrder(order: Order): PublicTrackingOrder {
  return {
    referenceNumber: order.referenceNumber,
    deliveryDate: order.deliveryDate,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    total: order.total,
    paidAmount: order.paidAmount,
    items: order.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
  };
}
