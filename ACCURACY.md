# What the fact check catches, and what it misses

The fact check compares a rewrite with your draft and flags numbers, prices, dates, names and web addresses that the draft does not support. It runs without a model, so anyone can repeat these results with `node scripts/accuracy.mjs`.

These are cases we wrote to probe it, hard ones included. They are not a sample of real traffic and the share below is not an error rate.

- Changed or invented facts flagged: 17 of 27
- Faithful rewrites passed: 11 of 11

## Misses

Read your copy before you publish. These got through:

| Draft | Rewrite | Should | Did |
|---|---|---|---|
| The kit is $40. | The kit is €40. | flag | pass |
| Coffee is $14. Tea is $9. | Coffee is $9. Tea is $14. | flag | pass |
| We sell cups. | Trusted for three decades. | flag | pass |
| The bag holds 12 ounces. | The bag holds 12 pounds. | flag | pass |
| We roast near the river. | Memphis is where we roast. | flag | pass |
| We ship across the state. | We ship to canada. | flag | pass |
| We ship on weekdays. | We ship free on weekdays. | flag | pass |
| We fix brakes. | We are the award-winning brake shop. | flag | pass |
| We do not offer refunds. | We offer refunds. | flag | pass |
| Some parts carry a warranty. | Every part carries a warranty. | flag | pass |

## Handled correctly

| Draft | Rewrite | Should | Did |
|---|---|---|---|
| Bags are $14.50. | Bags are $15.50. | flag | flag |
| We have 30 staff. | Plans start at $30. | flag | flag |
| Setup costs $1,200. | Setup is $1200. | pass | pass |
| Call us for a quote. | Quotes start at $99. | flag | flag |
| We have 2 roasters and 30 staff. | Save 30% today. | flag | flag |
| Members save 10 percent. | Members save 10%. | pass | pass |
| Members save 10%. | Members save 15%. | flag | flag |
| We sit on a small ranch. | We sit on 400 acres. | flag | flag |
| We sit on a small ranch. | We sit on four hundred acres. | flag | flag |
| We run twelve trucks. | We run 12 trucks. | pass | pass |
| We sell cups. | Trusted by 10k people. | flag | flag |
| Cups hold 400 ml. | Cups hold 400ml. | pass | pass |
| Open 8:00 AM to 5:00 PM. | Open 8:00 PM to 5:00 AM. | flag | flag |
| Open 8 am to 5 pm. | Open 8:00 AM to 5:00 PM. | pass | pass |
| Entries close soon. | Entries close January 15. | flag | flag |
| The sale starts January 15. | The sale starts on 15 January. | pass | pass |
| The sale starts January 15. | The sale starts January 16. | flag | flag |
| We opened in 2019. | We opened in 2009. | flag | flag |
| We roast every Tuesday. | We roast every Friday. | flag | flag |
| We roast every Tuesday. | We roast on Tuesdays. | pass | pass |
| We roast in Arkansas. | We roast in Kansas. | flag | flag |
| We roast near the river. | We roast near Memphis. | flag | flag |
| Our shop is in New York City. | Visit our New York shop. | pass | pass |
| We make a tonic. | Our tonic is FDA approved. | flag | flag |
| Find us at example.com. | Find us at example.org. | flag | flag |
| Find us at https://example.com/. | Find us at example.com. | pass | pass |
| We sell cups. | Cups cost [PRICE] in [CITY]. | pass | pass |
| We fix brakes and we do it well. | We fix brakes well. | pass | pass |

Found a miss that is not listed? [Open an issue](https://github.com/letsgotime/rail-redline/issues/new/choose).
