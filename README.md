# Foodie House | Restaurant Ordering & Operations

An AI-assisted B.Tech portfolio project exploring a restaurant's customer and staff workflows using a static JavaScript frontend and Supabase.

**Status:** Educational, early working prototype (November 30, 2026 snapshot). This repository is not a production deployment. Newer QR session, additional-order and kitchen-screen changes are not included in this archived version.

## What the snapshot includes

- Customer menu, search, cart and dine-in/takeaway ordering
- Table reservation requests, order tracking and waiter/bill requests
- Owner, waiter and kitchen role-based views in one staff dashboard
- Supabase authentication, PostgreSQL tables and row-level security policies
- Server-side order pricing and role-constrained order status changes
- Menu image upload and menu administration for owners

## Stack

HTML, CSS, JavaScript (ES modules), Supabase JS v2, PostgreSQL, Supabase Auth and Storage.

## Architecture

```mermaid
flowchart LR
  C[Customer page] --> API[Supabase client]
  S[Staff dashboard] --> API
  API --> AUTH[Authentication]
  API --> RPC[SQL functions]
  API --> RLS[Tables and row-level policies]
  RPC --> DB[(PostgreSQL)]
  RLS --> DB
  API --> IMG[Menu image storage]
```

## Local setup (test data only)

1. Use a new disposable Supabase project, not your live restaurant database.
2. Read [SETUP.txt](SETUP.txt) and [SECURITY.md](SECURITY.md). Review the SQL against your project's schema before running it.
3. Apply `supabase_setup.sql` in the disposable project; create test staff accounts and assign the appropriate roles.
4. Edit your local `config.js` with your test project URL and **publishable/anon** key only. Never use a secret or service-role key in the browser. Avoid committing real project settings.
5. Serve the files via a local HTTP server, for example `python -m http.server 5500`.
6. View `http://localhost:5500/index.html` for the customer interface and `http://localhost:5500/staff.html` for staff.
7. Use fictitious customer, phone and order data while testing.

## Verification and roadmap

A static review and JavaScript syntax checks were performed on this archived snapshot. A real database integration test and full authorization test are still required. Production readiness requires abuse protection, stricter data access, QR session validation and additional regression tests. See SECURITY.md for the review scope.

This is a personal educational project built with AI coding assistance. The goal is to understand, test, document and progressively improve each feature.
