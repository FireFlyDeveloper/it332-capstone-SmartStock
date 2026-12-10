import { randomBytes } from 'node:crypto';

/**
 * Creates an unguessable, opaque public tracking reference with 96 bits of
 * cryptographic randomness. Its 32-character format fits orders.order_no.
 */
export function generateTrackingReference(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const token = randomBytes(12).toString('hex').toUpperCase();
  return `SS-${year}-${token}`;
}
