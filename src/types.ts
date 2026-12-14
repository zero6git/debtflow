// DebtFlow domain types. All money is in dollars (floats, rounded to cents at the edges).
// All dates are local calendar dates as 'YYYY-MM-DD' strings.

export type PayFrequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';

/** User-facing strategies. 'minimum' is an internal baseline (pay minimums only, extra cash idle). */
export type Strategy = 'avalanche' | 'snowball' | 'hybrid';
export type SimStrategy = Strategy | 'minimum';

/** Minimum due = MIN(statementBalance, MAX(floor, pct% of statement + [interest charged])) + any past-due amount. */
export interface MinPaymentRule {
  floor: number;            // e.g. 25
  percentOfBalance: number; // e.g. 2  (means 2%)
  includeInterest: boolean; // add the cycle's interest charge on top of the % portion
}

export interface CreditCard {
  id: string;
  name: string;            // card name / issuer
  balance: number;         // current balance ($)
  limit: number;           // credit limit ($)
  apr: number;             // purchase APR (%), e.g. 22.99
  minRule: MinPaymentRule;
  closingDay: number;      // statement closing day, 1–31 (clamped to month length)
  dueDay: number;          // payment due day, 1–31 (clamped)
  lateFee: number;         // fee charged if the minimum is missed ($)
}

export interface CashFlow {
  monthlyBudget: number;   // total cash for all cards per month
  frequency: PayFrequency;
  nextPayday: string;      // 'YYYY-MM-DD'
}

export interface Profile {
  version: 1;
  cards: CreditCard[];
  cashFlow: CashFlow;
  strategy: Strategy;
  extraMonthly: number;    // simulator slider value
  checklistDone: Record<string, boolean>;
  isSample: boolean;
}

export type PayReason = 'highestApr' | 'smallestBalance' | 'utilization';

export interface PaymentEvent {
  date: string;
  cardId: string;
  amount: number;
  kind: 'minimum' | 'extra';
  dueDate?: string;        // the statement due date this payment counts toward
  reason?: PayReason;      // why the engine chose this card (a code; the UI translates it)
  apr?: number;            // the card's APR, for the 'highestApr' reason text
}

export interface StatementEvent {
  date: string;            // closing date
  cardId: string;
  statementBalance: number;
  interestCharged: number;
  minimumDue: number;
  dueDate: string;
  estimated?: boolean;     // the statement already open when the plan starts (its numbers are estimates)
}

export interface LateEvent {
  date: string;
  cardId: string;
  fee: number;
  unpaid: number;
}

export interface SeriesPoint {
  month: string;           // 'YYYY-MM'
  total: number;
  byCard: Record<string, number>;
}

export interface SimResult {
  strategy: SimStrategy;
  extraMonthly: number;
  debtFreeDate: string | null;   // null = not paid off within the horizon
  months: number | null;
  totalInterest: number;
  totalPaid: number;
  lateFees: number;
  lateEvents: LateEvent[];
  payments: PaymentEvent[];
  statements: StatementEvent[];
  paydays: string[];
  series: SeriesPoint[];
  payoffDates: Record<string, string | null>; // when each card hits $0 and stops accruing interest
  capped: boolean;
}
