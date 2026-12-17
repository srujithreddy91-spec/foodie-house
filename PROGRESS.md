# Foodie House · Recovery panel

[Changes since main](https://github.com/srujithreddy91-spec/foodie-house/compare/main...recovery-frontend) · [Branch activity](https://github.com/srujithreddy91-spec/foodie-house/commits/recovery-frontend/)

| Area | Checkpoint | Verification |
|---|---|---|
| Supabase | Guest functions and response fields inspected | Read-only |
| Reservations | Email, form reset and submission guard | [4 simulated tests passed](tests/customer-booking.test.cjs) |
| Checkout | QR identification, first order, acceptance and takeaway | [Simulated tests passed](tests/qr.test.cjs) |
| Additional orders | Reload and retry with same request ID | [Simulated test passed](tests/qr.test.cjs) |
| Running bill | Display and bill request connected in [customer.js](customer.js) | Live test pending |
| Staff and notifications | Integration review pending | No messages sent |

### Next verification
- [ ] Check a real QR link format against the supported query names `qr` and `qr_token`. Keep real tokens private.
- [ ] Verify the customer and waiter flow in a controlled browser session. Use Refresh status after staff accepts the first order.
- [ ] Verify bill request and payment closure with staff.
- [ ] Check delivery of booking messages with test contacts.

### Test locally
Run `node --test tests/*.cjs` from the repository root. The tests simulate database responses. No real orders are submitted. The checked-in configuration uses placeholders. Do not run the archived setup SQL against an existing project.

This panel is updated by commits. Refresh to see the latest checkpoint.
