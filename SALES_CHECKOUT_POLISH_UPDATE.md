# Sales & Checkout polish update

- Replaced sale-completed inline messaging with a confirmation modal shown only after checkout succeeds.
- Modal includes transaction reference, amount, branch, payment method, print receipt, and new-sale action.
- Receipt header uses the workspace business name and transaction branch.
- Address line is present but intentionally blank until a business-address field is confirmed in the current database schema; no guessed column was queried.
- Branch destination changes show a blocking loading state while refreshed branch props load.
- Existing checkout RPC, stock validation, and permission checks are unchanged.
