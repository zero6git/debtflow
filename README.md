# DebtFlow

A credit card recovery planner for people who are carrying balances on 3 or more cards with different due dates. It simulates interest day by day and builds a payment plan for each payday.

```bash
npm install
npm run dev            # local dev server
npm test               # engine tests (vitest)
npm run build          # normal Vite build → dist/
npm run build:single   # one self-contained index.html → dist-single/
```

## Architecture

```
src/
  types.ts              Domain interfaces (CreditCard, CashFlow, Profile, SimResult …)
  engine/               Pure TypeScript with no React. Unit-tested.
    dates.ts            Local-date helpers, payday generator (weekly/biweekly/semi-monthly/monthly)
    interest.ts         DPR, daily-compounding interest, ADB, minimum-payment rule, utilization bands
    simulate.ts         Day-by-day simulator + strategy allocation (avalanche/snowball/hybrid/minimum)
    transfer.ts         Balance-transfer break-even (monthly-compounding estimate)
    plan.ts             Deficit check, hardship script, calendar month builder, checklist generator
    engine.test.ts
  i18n/                 en.json + fr.json (all UI text), index.ts (i18next setup, useLoc hook, setLanguage),
                        format.ts (en-CA / fr-CA money, dates, ordinals, weekday names)
  storage.ts            localStorage adapter (replace with Supabase/Firebase. Only load/save are called)
  sample.ts             One-click demo profile
  components/           CardsTab, CalendarTab, SimulatorTab, ChecklistTab, HelpTab (in-app how-to), LearnSection (how credit cards work, from FCAC; LAST_CHECKED date inside)
  App.tsx               State, hash routing (#cards #calendar #simulator #checklist #help), headline KPIs
```

### Engine: each simulated day

1. **Payday:** add `(budget + extra) × 12 / paychecksPerYear` to a cash pool, then allocate it:
   - Pay every issued minimum, earliest due date first.
   - *Hybrid only:* hold back the estimated minimum for any statement that closes before the next paycheque.
   - Send the rest of the cash to the strategy's target:
     - Avalanche: highest APR first.
     - Snowball: smallest balance first.
     - Hybrid: bring cards above 30% utilization down to 30% (highest APR first), then Avalanche.
2. **Due date:** if part of the minimum is still unpaid, add the late fee and carry the unpaid amount into the next minimum.
3. **Interest:** `(principal + accrued) × APR/365`. Interest compounds daily on the full balance because there is no grace period.
4. **Statement close:** post the accrued interest, then set the minimum to `MIN(balance, MAX(floor, pct%·balance [+ interest])) + pastDue`. The due date is the next due day after the close.

Start state: interest since the last statement close is already accruing. If the last statement's due date is still ahead, the engine assumes that minimum is unpaid.

### Languages (English / French)
- i18next + react-i18next. All text is in `src/i18n/en.json` and `fr.json`; nothing user-facing is hardcoded.
- French is Canadian French with "vous". Money, dates and numbers use the fr-CA locale (`1 234,56 $`, `17 déc. 2027`).
- The engine is language-free: payments carry reason codes (`highestApr`, `smallestBalance`, `utilization`), and
  `plan.ts` receives the translate function + formatters as a parameter. One codebase, no duplicated logic.
- Language: the saved choice (`localStorage` key `debtflow:lang`), else the browser language, else English.
  The EN | FR switch in the header changes it immediately and sets `<html lang>`.
- To add a language: add `xx.json` with the same keys (the test suite checks key, placeholder and plural parity),
  register it in `i18n/index.ts`, and add its locale to `LOCALE` in `i18n/format.ts`.

### Assumptions and limits
- No new purchases are made (cards are frozen). There is no penalty APR, no promo APR, and no cash-advance balances.
- "Interest stops" means the day a card reaches $0. In practice the grace period comes back only after 1–2 statements are paid in full.
- Under Hybrid, cash held in reserve earns nothing. That costs a little interest compared with Avalanche, in exchange for never starving a due date. The Simulator shows the cost.
- LocalStorage is plain text. The app never asks for card numbers.
