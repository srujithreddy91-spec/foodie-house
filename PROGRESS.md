# Foodie House · Recovery panel

[Review code changes](../../compare/main...recovery-frontend) · [Customer code](customer.js)

| Area | Status | Evidence |
|---|---|---|
| Reservations | 4 tests passed | [Mocked tests](tests/customer-booking.test.cjs) |
| Database | Read-only inspection complete | Guest booking, QR, session and bill signatures checked |
| QR checkout | In progress | Restore first order, kitchen acceptance handoff and retry |
| Takeaway | In progress | Switch to dedicated guest function |
| Live orders and notifications | Pending | Separate controlled integration test required |

Refresh after each update. This file records development checkpoints. It has no connection to customer records.
