import { round2 } from './interest';

// Balance-transfer break-even. An estimate: interest compounds monthly (APR / 12), the same payment every month.

export interface TransferInput {
  balance: number;        // amount to move ($)
  currentApr: number;     // rate on the card today (%)
  feePct: number;         // transfer fee (% of the amount)
  promoApr: number;       // promotional rate (%)
  promoMonths: number;    // promo length
  afterApr: number;       // rate once the promo ends (%)
  monthlyPayment: number; // same payment in both scenarios ($)
}

export interface Payoff {
  months: number | null;  // null = never paid off at this payment
  interest: number;
  fee: number;
  total: number;          // interest + fee
}

export interface TransferResult {
  stay: Payoff;
  move: Payoff & { leftAtPromoEnd: number };
  /** positive = the transfer saves money; null when either side never pays off */
  saving: number | null;
}

const CAP = 600; // 50 years

function payoff(principal: number, rateFor: (month: number) => number, payment: number, promoMonths = 0) {
  let bal = principal, interest = 0, leftAtPromoEnd = 0;
  for (let m = 0; m < CAP; m++) {
    if (m === promoMonths) leftAtPromoEnd = bal;
    const i = (bal * rateFor(m)) / 100 / 12;
    bal += i; interest += i;
    bal -= Math.min(payment, bal);
    if (bal <= 0.005) return { months: m + 1, interest: round2(interest), leftAtPromoEnd: round2(m + 1 <= promoMonths ? 0 : leftAtPromoEnd) };
  }
  return { months: null, interest: round2(interest), leftAtPromoEnd: round2(leftAtPromoEnd) };
}

export function compareTransfer(x: TransferInput): TransferResult {
  const b = Math.max(0, x.balance);
  const s = payoff(b, () => x.currentApr, x.monthlyPayment);
  const fee = round2((b * x.feePct) / 100);
  const mv = payoff(b + fee, (m) => (m < x.promoMonths ? x.promoApr : x.afterApr), x.monthlyPayment, x.promoMonths);
  const stay: Payoff = { months: s.months, interest: s.interest, fee: 0, total: s.interest };
  const move = { months: mv.months, interest: mv.interest, fee, total: round2(mv.interest + fee), leftAtPromoEnd: mv.leftAtPromoEnd };
  return { stay, move, saving: stay.months != null && move.months != null ? round2(stay.total - move.total) : null };
}
