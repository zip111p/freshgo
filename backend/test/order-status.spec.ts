import { canTransition, OrderStatus } from '../src/orders/order-status';

describe('order status state machine (BR-02)', () => {
  const legal: [OrderStatus, OrderStatus][] = [
    ['PLACED', 'ACCEPTED'], ['PLACED', 'REJECTED'], ['PLACED', 'CANCELLED'],
    ['ACCEPTED', 'PREPARING'], ['ACCEPTED', 'CANCELLED'],
    ['PREPARING', 'OUT_FOR_DELIVERY'], ['OUT_FOR_DELIVERY', 'DELIVERED'],
  ];
  it.each(legal)('allows %s -> %s', (a, b) => expect(canTransition(a, b)).toBe(true));

  const illegal: [OrderStatus, OrderStatus][] = [
    ['PLACED', 'DELIVERED'], ['PREPARING', 'CANCELLED'], ['DELIVERED', 'PLACED'],
    ['CANCELLED', 'ACCEPTED'], ['REJECTED', 'ACCEPTED'], ['OUT_FOR_DELIVERY', 'PREPARING'],
  ];
  it.each(illegal)('rejects %s -> %s', (a, b) => expect(canTransition(a, b)).toBe(false));
});
