# Oversite.ng — V3 Parametric Credit & Yearly Subscription Specification

> **Status**: Updated for Review (`1 Credit = ₦500`, Yearly-Only Plans, 100% Credit-Only Client UX, Full Admin-Driven Auto-Recalculation Engine).

---

## 1. Core Commercial Principles

1. **Constant Base Credit Value (`1 Credit = ₦500`)**:
   - Every credit has a single, uniform base price of **₦500** (configurable by Admin in `/admin/pricing`).
   - Subscriptions do **not** discount the price per credit — instead, every yearly plan includes a generous block of credits at **₦500/credit**, plus a clear **Platform Membership Fee** that funds property listings, SLA priority, dedicated managers, and executive reporting.
   - Subscribers receive discounts **only when purchasing Credit Pack Top-Ups** (`5% / 10% / 15% off`) and on **Vulnerability Test credits** (`5% / 20% off`).
2. **100% Credit-Only Client Experience**:
   - End users (Clients) **only see Credits** on every service/task screen — **including Vulnerability Test**.
   - Clients only see **NGN cash** when buying a **Yearly Subscription** or a **Credit Pack Top-Up**.
   - **Field Agents** are the only users who see and receive **NGN cash** (fixed NGN payout → `agent_wallets` → Paystack Transfer to bank).
3. **Yearly-Only Subscriptions**:
   - No monthly subscription option. Paid tiers are billed **once per year**: **₦40,000 / yr**, **₦105,000 / yr**, and **₦260,000 / yr**.
4. **100% Admin-Driven Parametric Recalculation**:
   - Every pricing variable (credit price, plan price, included credits, module credit weights, pack sizes, subscriber discounts, agent payout %, multipliers, and 4-bucket treasury splits) is controlled live from **`/admin/pricing`**.
   - Changing **any** variable automatically recalculates every downstream number across Checkout, Billing, Agent Payouts, Fulfillment Reserve, and `/admin/finance` — zero hardcoded formulas.

---

## 2. Yearly Subscription Plans (at `1 Credit = ₦500`)

Formula: `Platform Membership Fee = Yearly Price − (Included Credits × Credit Value)`

| Feature | Free | Basic | Standard | Premium |
| :--- | :---: | :---: | :---: | :---: |
| **Billing Cycle** | None | **Yearly Only** | **Yearly Only** | **Yearly Only** |
| **Yearly Price (₦)** | **₦0** | **₦40,000 / yr** | **₦105,000 / yr** | **₦260,000 / yr** |
| **Platform Membership Fee** *(100% Oversite Revenue)* | ₦0 | **₦10,000 / yr** *(25.0%)* | **₦30,000 / yr** *(28.6%)* | **₦90,000 / yr** *(34.6%)* |
| **Included Credits Value** *(Price − Fee)* | ₦0 | ₦30,000 | ₦75,000 | ₦170,000 |
| **Included Annual Credits** *(÷ ₦500)* | 0 Credits | **60 Credits** | **150 Credits** | **340 Credits** |
| **Listed Properties Cap** | 0 | **1 Property** | **1 Property** | **3 Properties** |
| **Agent Assignment SLA** | Standard | **Within 24 hours** | **Within 12 hours** | **Within 2 hours** |
| **Account Manager** | Standard support | Shared support (WhatsApp, email) | Named support contact | **Dedicated accredited manager** |
| **Executive Reporting** | Per-task reports | Per-task + 2 Expert Review Reports/yr | Monthly summary + Quarterly Expert Review | Monthly report + Quarterly portfolio call + Bi-Monthly Expert Review |
| **Credit Pack Top-Up Discount** | **0%** | **5% off** | **10% off** | **15% off** |
| **Vulnerability Test Discount** | 0% | 0% | **5% off** | **20% off** |

### Unit Economics Check per Subscriber (Before Any Top-Ups)
Assuming default **Agent Payout = 40% of Credit Value** (`₦200 / credit` weight):

| Plan | Yearly Cash | Membership Fee (100% Kept) | Max Agent Payout (if 100% credits used) | Task Gross Margin | **Total Oversite Gross Profit** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Basic** | ₦40,000 | ₦10,000 | ₦12,000 *(60 × ₦200)* | ₦18,000 | **₦28,000 (70.0%)** |
| **Standard** | ₦105,000 | ₦30,000 | ₦30,000 *(150 × ₦200)* | ₦45,000 | **₦75,000 (71.4%)** |
| **Premium** | ₦260,000 | ₦90,000 | ₦68,000 *(340 × ₦200)* | ₦102,000 | **₦192,000 (73.8%)** |

---

## 3. Service Credit Weights & Agent Fee Review (at `1 Credit = ₦500`)

Because `1 Credit = ₦500`, each module's credit weight directly determines both its **client credit cost** and its **auto-calculated Agent Fee** (`Credits × ₦500 × Agent Payout %`).

### Recommended Weights (Preserves Healthy Lagos Agent Payouts)
At `Agent Payout % = 40%` (`₦200/credit` default, adjustable per module in `/admin/pricing`):

| Module | Client Cost (Credits) | Implied NGN Value *(× ₦500)* | Auto Agent Fee *(40%)* | Oversite Gross Margin *(60%)* |
| :--- | :---: | :---: | :---: | :---: |
| **Quick Errands** | **20 Credits** | ₦10,000 | **₦4,000** | ₦6,000 |
| **Document Processing** | **20 Credits** | ₦10,000 | **₦4,000** | ₦6,000 |
| **Legal Advisory** | **40 Credits** | ₦20,000 | **₦8,000** | ₦12,000 |
| **Law Enforcement Liaison** | **60 Credits** | ₦30,000 | **₦12,000** | ₦18,000 |
| **Project Review** (`PROJECT_WATCH`) | **100 Credits** | ₦50,000 | **₦20,000** | ₦30,000 |
| **Due Diligence** | **100 Credits** | ₦50,000 | **₦20,000** | ₦30,000 |
| **Property Oversite** | **200 Credits** | ₦100,000 | **₦40,000** | ₦60,000 |
| **Vulnerability Test** *(Standard)* | **700 Credits** *(Std -5% = 665 cr; Prem -20% = 560 cr)* | ₦350,000 | **₦140,000** | ₦140,000 – ₦210,000 |
| **Vulnerability Re-Test** *(≤ 90 days)* | **350 Credits** *(50%)* | ₦175,000 | **₦70,000** | ₦105,000 |

> **Why `20 / 40 / 60 / 100 / 200 / 700` instead of `10 / 20 / 30 / 50 / 100` at ₦500/credit?**
> - If Quick Errands were `10 credits × ₦500 = ₦5,000`, a 40% agent fee would only be **₦2,000** (too low for Lagos transport + time).
> - With **20 Credits = ₦10,000**, the agent earns a realistic **₦4,000** (or **₦4,500–₦5,000** if Admin bumps `agentPayoutPct` to 45%–50%), while a **Basic** subscriber's 60 credits covers **3 Quick Errands (60 cr)** or **1 Legal Advisory + 1 Errand (60 cr)**, **Standard's 150 credits** covers **1 Due Diligence (100 cr) + 1 Legal Advisory (40 cr)**, and **Premium's 340 credits** covers **1 Property Oversite (200 cr) + 1 Due Diligence (100 cr) + 1 Legal Advisory (40 cr)**.
> - Even on a **Premium 15%-discounted top-up pack** (`₦425/credit`), 20 credits = `₦8,500` revenue minus `₦4,000` agent pay = **₦4,500 (53% gross margin)** — Oversite is **never underwater**!
> - **Pass-Through Costs** (registry/court/notary fees & errand goods) are billed separately at cost and reimbursed 100% to the agent.

---

## 4. Prepaid Credit Packs (Auto-Calculated from `creditValueNgn`)

Formula: `Pack Price = Pack Credits × creditValueNgn × (1 − Subscriber Pack Discount %)`

| Pack | Credits | Free User (0% off) | Basic (-5%) | Standard (-10%) | Premium (-15%) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Starter Pack** | **50** | **₦25,000** | ₦23,750 | ₦22,500 | ₦21,250 |
| **Value Pack** | **150** | **₦75,000** | ₦71,250 | ₦67,500 | ₦63,750 |
| **Pro Pack** | **400** | **₦200,000** | ₦190,000 | ₦180,000 | ₦170,000 |
| **Enterprise Pack** | **1,000** | **₦500,000** | ₦475,000 | ₦450,000 | ₦425,000 |

- **Single-Task Pilot Top-Up (Free Users)**: Exact credits for 1 task priced at `singleTaskCreditRateNgn` (default **₦600/credit**, i.e., +20% above pack rate — e.g. 20 credits = ₦12,000 for 1 Quick Errand), encouraging pack or plan upgrades.
- **Pack Validity**: 12 months from purchase (FIFO spend after annual plan credits).

---

## 5. Admin Live Parametric Pricing Engine (`/admin/pricing`)

Nothing is hardcoded. Changing **any input variable** in `/admin/pricing` saves to PostgreSQL (`platform_pricing_config`) and **instantly recalculates every dependent value** across the entire platform (live preview table in Admin before hitting **Save & Publish**, then live across User Billing, Task Checkout, Agent Payouts, and `/admin/finance`):

| Admin Variable Group | Editable Inputs | Automatically Recalculates |
| :--- | :--- | :--- |
| **1. Global Credit Parameters** | `creditValueNgn` (`₦500`), `singleTaskCreditRateNgn` (`₦600`), `packExpiryMonths` (`12`), `usdFxRateNgn` (`₦1,500`) | All subscription credit values, membership fees, all 4 pack prices × 4 tiers, US\$ reference prices, and implied NGN task values |
| **2. Agent Payout Rules** | `defaultAgentPayoutPct` (`40%`), per-module `agentPayOverrideNgn` (optional), `minWithdrawalNgn` (`₦5,000`) | Default fixed NGN Agent Pay for every module, Fulfillment Reserve (`Active Credits × creditValueNgn × agentPayoutPct`), and per-task gross margin |
| **3. Module Credit Weights** | `credits` per module (`20 / 20 / 40 / 60 / 100 / 100 / 200 / 700`), `retestDiscountPct` (`50%`) | Client checkout credit cost, Standard/Premium Vulnerability Test credit cost, default Agent Pay, and margin preview |
| **4. Subscription Tiers** | Per tier (`BASIC`, `STANDARD`, `PREMIUM`): `yearlyPriceNgn`, `includedCredits`, `topUpDiscountPct`, `vulnTestDiscountPct`, `maxListedProperties`, `assignSlaHours` | Platform Membership Fee (`yearlyPrice - includedCredits × creditValue`), max agent liability, guaranteed gross profit %, discounted pack prices, and `/billing` plan cards |
| **5. Credit Pack Sizes** | Pack definitions (`Starter 50`, `Value 150`, `Pro 400`, `Enterprise 1,000`) | Pack NGN prices for Free, Basic, Standard & Premium tiers |
| **6. Multipliers & Cancellation** | `outerZoneMultiplier` (`1.5×`), `complexityMultiplier` (`2.0×`), `cancelPreAssignRefundPct` (`100%`), `cancelDispatchedRefundPct` (`50%`), `cancelCompletedRefundPct` (`0%`) | Live task credit quotes, scaled agent pay, and automated refund ledger entries |
| **7. Treasury 4-Bucket Split** | `infraReservePct` (`20%`), `oversightStaffPct` (`35%`), `netProfitPct` (`45%`) *(validated to sum = 100%)* | Live 4-bucket income breakdown, Fulfillment Reserve liability, and net profit reporting in `/admin/finance` |

---

## 6. Treasury & 4-Bucket Income Split (Cashflow Safety)

1. **Fulfillment Reserve (Protected Liability)**:
   $$\text{Fulfillment Reserve} = \text{Total Unspent Active Credits} \times (\text{creditValueNgn} \times \text{defaultAgentPayoutPct})$$
   At `₦500 × 40% = ₦200/credit`, Oversite always holds `₦200` per unspent credit in reserve so agent payouts are 100% backed at all times.
2. **Instant Membership Revenue**: The Membership Fee portion of every yearly subscription (**₦10k / ₦30k / ₦90k**) is recognized immediately to fund managers, staff, and infrastructure.
3. **Per-Completed-Task Waterfall**:
   - **Bucket 1 — Field Agent Payout (`~40%` of credit value, fixed NGN)** → Credited to `agent_wallets` on Admin report approval → paid to agent bank via **Paystack Transfers**.
   - **Paystack Fee** (`~1.5% + ₦100`, capped at `₦2,000`) deducted.
   - **Remaining Gross Margin + Membership Fees** split automatically into:
     - **Bucket 2 — Infrastructure & Tech (`20%`)**: AWS, S3, SES, Maps, Paystack transfer fees.
     - **Bucket 3 — Internal Oversight Staff & QA (`35%`)**: Admins, moderators, QA reviewers, dedicated managers.
     - **Bucket 4 — Net Platform Profit (`45%` + 100% Expired Credit Breakage)**.

---

## 7. Hybrid Workforce (Single House Account + External Agents), Fair Pay & Scope Negotiation

### A. Single Official House Account (`Oversite Operations`) vs. External Agents
To avoid any conflict between salaried internal staff and independent field agents, **internal staff do NOT have individual agent accounts on the platform**:

| Account Type | Platform Setup | How Payouts & Accounting Work |
| :--- | :--- | :--- |
| **House Account (`Oversite Operations`, `isHouseAccount: true`)** | **One single company-owned operative account** on the platform. Admin assigns all internal-staff tasks to this account, replies to clients through it, and optionally logs an internal-only staff reference note (`internalAssigneeName`) for HR/ops tracking. | Completed task payouts credit the **Oversite House Wallet** (never withdrawn to an external individual). In `/admin/finance`, House Account earnings flow directly into **Bucket 3 (Internal Oversight Staff Payroll Pool)** + company revenue — keeping 100% uniform accounting while separating external liabilities from company-retained cash. |
| **External Accredited Agents (`isHouseAccount: false`)** | Independent vetted operatives with their own platform accounts, KYC, and verified Nigerian bank accounts. | Completed task payouts credit their personal `agent_wallets.balance_ngn` upon Admin report approval → paid out via **Paystack Transfers** (weekly Friday batch or PIN-verified on-demand withdrawal, min ₦5,000). |

### B. Fair External Agent Pay Framework (Fair to Agents, Safe for Oversite)
To ensure external agents are paid fairly for real Lagos/Nigeria field effort without ever bleeding Oversite:

1. **Fair Module Base Rates (Decoupled from Client Credits)**:
   - Agents never see client credits or subscription tiers — only their exact NGN offer before accepting.
   - Default fair base rates (editable in `/admin/pricing`, ~40%–45% of implied credit value):
     - **Quick Errands / Document Processing (20 cr)**: `₦4,000 – ₦4,500`
     - **Legal Advisory (40 cr)**: `₦8,000 – ₦10,000`
     - **Law Enforcement Liaison (60 cr)**: `₦12,000 – ₦15,000`
     - **Project Review / Due Diligence (100 cr)**: `₦20,000 – ₦25,000`
     - **Property Oversite (200 cr)**: `₦35,000 – ₦45,000`
     - **Vulnerability Test (700 cr)**: `₦120,000 – ₦140,000`
2. **Admin Effort Weighting + Margin Guardrail in `/admin/tasks/[id]`**:
   - Before dispatching to an external agent, Admin can adjust the exact NGN pay using quick effort weights (**Light `0.8×`**, **Standard `1.0×`**, **Heavy `1.25×`**, or **Custom NGN**) for distance, traffic, urgency, or complexity.
   - **Hard Margin Guardrail**: Live preview shows `Client Credit Value (₦)` vs. `Agent Pay (₦)` vs. `Oversite Margin (%)` and warns/blocks if a custom payout exceeds the configured ceiling (e.g., `> 55%` of credit value) without Super Admin override.
3. **100% Pass-Through Reimbursement**:
   - Official registry/court/notary fees and errand purchases are **never** deducted from an agent's labor fee — they are billed at cost to the client and reimbursed 100% to the agent.
4. **Fast, Predictable Settlement**:
   - Wallet is credited immediately upon Admin QA approval of the submitted report.
   - Paid out via **Paystack Transfers** on a predictable weekly schedule (e.g. Fridays) or PIN-verified on-demand withdrawal (min ₦5,000).

### C. Admin Task Triage, Module Re-Classification & Credit Negotiation
When a client submits a task, the base credits are **held (reserved)** and the task enters Admin Triage before dispatch. Admin has 3 actions:

1. **Approve & Dispatch As-Is**: Confirm module and credit cost → assign to an `INTERNAL_STAFF` or `EXTERNAL` operative.
2. **Re-Classify Module &/or Revise Credit Quote**:
   - If a client booked the wrong module (e.g., booked **Quick Errand — 20 cr** when the description is actually **Due Diligence — 100 cr**, or **Due Diligence** when it is actually a **Vulnerability Test — 700 cr**), or requested extra deliverables/locations:
   - Admin selects the **correct Module**, sets the **revised Credit Cost** (with optional itemized credit add-ons), and writes a clear **Client Explanation** (e.g., *"Based on your brief, this requires a full Land Registry Title Search under Due Diligence (100 Credits) rather than a Quick Errand."*).
   - Task moves to **`QUOTE_PENDING_CLIENT`** and alerts the client (in-app + SSE + email) strictly in **Credits** (never cash).
3. **Client Decision**:
   - **Accept Revised Quote**: Additional credit delta is reserved (or client is prompted to top up a Credit Pack if balance is short) → task moves straight to dispatch.
   - **Decline / Cancel**: **100% of initially reserved credits** are immediately refunded to the client's credit wallet (pre-dispatch cancellation = 100% refund).

---

## 8. Quick Sign-Off Before Implementation

1. **Credit Weights at ₦500/credit**: Confirm the recommended **`20 / 20 / 40 / 60 / 100 / 100 / 200 / 700`** credit weights (so agents earn **₦4,000 – ₦140,000** per task) — remember Admin can tweak any weight or `creditValueNgn` live in `/admin/pricing` anytime!
2. **Included Annual Credits**: Confirm **Basic = 60 cr (₦30k + ₦10k fee)**, **Standard = 150 cr (₦75k + ₦30k fee)**, **Premium = 340 cr (₦170k + ₦90k fee)**.
3. **Document Processing**: Keep inside **Quick Errands** (20 credits) or add as a separate 8th module?
4. **Ready to Build**: Once you say go, I will implement the live parametric pricing engine, database config, updated credit ledger (annual cycle + FIFO 12-month packs + credit reservation + 100%/50%/0% cancel refunds), credit-only Client Checkout & Billing UI, live `/admin/pricing` calculator dashboard, and `/admin/finance` 4-bucket treasury + Paystack live webhook & transfer enforcement.
