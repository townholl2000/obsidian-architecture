import type { PaidAction } from './budget-policy';

export async function reservePaidAttempt(
  _action: PaidAction
): Promise<boolean> {
  return true;
}