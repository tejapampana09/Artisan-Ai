// Only a successful checkout may populate this screen. Discard on sign-out
// or process restart, and never treat an incoming link as a paid order.
type Receipt = { orderIds: string[]; total: number };
let receipt: Receipt | null = null;
export function rememberReceipt(orderIds: string[], total: number) {
  receipt = { orderIds: [...orderIds], total };
}
export function currentReceipt() { return receipt; }
export function clearReceipt() { receipt = null; }
