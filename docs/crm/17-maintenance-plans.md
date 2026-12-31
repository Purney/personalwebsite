# Phase 17 · Maintenance plans

## Quoting

Open a project quote or Quote templates. New quotes start with Essential (£350) and Enhanced (£550). Add or remove cards to offer between one and twelve options. Give each a unique name. Prices are monthly in GBP. The minimum is £350, or £550 for a plan named Enhanced. Both include hosting, maintenance, security updates and monitoring.

| Monthly terms | Essential | Enhanced |
| --- | --- | --- |
| Minor fixes | 120 minutes | 240 minutes |
| Data corrections | Monthly, 120 minutes | Weekly, 240 minutes |
| Email and initial response | Standard, two UK working days | Priority, one UK working day |
| Calls | Monthly, 30 minutes | Fortnightly, 30 minutes |

Edit the terms per project. Shared extras such as issue sheets add separate allowances to every option. Unused minutes expire each billing month. Extra work defaults to £50 per hour or £350 per day and needs separate approval. Private contribution estimates use the entered costs and assume full use of time and scheduled calls. The cost inputs stay in the browser.

1. Save and approve the version. For several plans, print the comparison and obtain the client's choice outside the portal.
2. Record that choice in the CRM. The final version retains the original expiry and requires its own approval. A single plan goes directly to final approval.
3. Print the final quote, obtain both signatures and record the signed reference. The signed version binds the fee, response target and service allowances. Stripe and BACS use that fee through the existing approval workflow.
4. At handover, the primary client can see the plan, remaining minutes and review target. Record time under the appropriate service. Set ticket deadlines manually for UK working-day agreements. Weekly and fortnightly review targets are calculated from handover. They do not schedule appointments or perform data updates.
5. A change request creates a support ticket. Agree the amendment and next effective billing cycle separately. Coordinate any subscription or bank invoice changes manually. There is no automatic repricing of signed work.

## Safeguards

No migration. Earlier signed terms and historical quote fingerprints stay intact. Existing templates keep their saved values until edited. A newly edited version of an unsigned legacy proposal requires review before signature. Additional projects copy their own template snapshot. Changing a template never rewrites a project.

The integration tests use isolated records, including comparison approval, rejected signatures, version binding, service limits and month-end rollover. The mobile browser test exercises real form controls and the script policy. Real billing and client messages are outside the tests.
