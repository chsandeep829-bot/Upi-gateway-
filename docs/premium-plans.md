# Premium plans — review proposal

## Pricing

All prices are in INR. Yearly billing is priced at 10 × the monthly price (two months free).

| Plan | Monthly | Yearly | Monthly payment-link allowance |
| --- | ---: | ---: | ---: |
| Free | ₹0 | ₹0 | 5 |
| Starter | ₹99 | ₹990 | 100 |
| Growth | ₹299 | ₹2,990 | 1,000 |
| Business Pro | ₹699 | ₹6,990 | 5,000 |
| Enterprise | Custom | Custom | Custom |

Free remains available forever and does not expire.

## Important release boundary

This change adds the plan catalogue and records paid-plan requests for review. It does not collect money, activate paid entitlements, renew subscriptions, or cancel a paid subscription. Those operations must wait for a verified billing provider integration and server-side payment confirmation. Until then, every account remains on the Free entitlement and the existing five-link monthly limit remains enforced.

The merchant profile form is not a payment gateway credential flow. Merchant IDs and UPI IDs do not authorize provider API access and do not verify UPI settlement.
