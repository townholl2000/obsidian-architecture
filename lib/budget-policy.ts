// Conservative test allowances, NOT provider billing records. No refunds on failed/ambiguous requests.
export const TEST_LIMIT_CENTS=500;
export const TEST_MAX_RENDERS=3;
export const RESERVATION={materials:10,render:100} as const;
export type PaidAction=keyof typeof RESERVATION;
export function nextBudget(current:{reservedCents:number;renders:number;materials:number},action:PaidAction) {
  const {reservedCents,renders,materials}=current;
  if(![reservedCents,renders,materials].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Invalid budget');
  const cost=RESERVATION[action];
  if(reservedCents+cost>TEST_LIMIT_CENTS || (action==='render' && renders>=TEST_MAX_RENDERS)) return null;
  return {reservedCents:reservedCents+cost,renders:renders+(action==='render'?1:0),materials:materials+(action==='materials'?1:0)};
}
