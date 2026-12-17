# Security and privacy review

## Scope
Static review of the saved November 30, 2026 archive, not a review of a live database or later QR-order changes. No production credentials, real customer records or exports are needed for this repository. The supplied config file contains placeholders only.

## Existing controls observed
- RLS enabled for the six application tables.
- Authentication and staff-role checks on protected workflows.
- Server-calculated order prices, basic input validation and row locking for order state changes.
- Explicit RPC grants and an empty function search path.
- Escaping of many user-controlled strings before HTML rendering.

## Open items before a production deployment
- Restrict kitchen access to only fields needed to fulfill orders; minimize exposure of customer phone numbers and other personal information.
- Restrict mutable columns in reservation and service-request updates; enforce allowed server-side status transitions.
- Ensure public order and service-request creation cannot be abused; add rate limits, bounded input sizes and server-side validation.
- Replace order-number/phone tracking with stronger unguessable authenticated or session-based verification and request throttling.
- Add QR table-token/session validation for newer versions; test session expiration and duplicate/additional orders.
- Review external image URLs, apply an appropriate Content Security Policy, and pin dependency versions.
- Complete authorization and integration tests using test staff roles and fake customer records.

## Safe configuration
Never commit service-role keys, secret API keys, database passwords, access tokens, real QR tokens, customer information or database exports. Only use a publishable key or legacy anon key in a browser, with tested RLS and grants. Refer to https://supabase.com/docs/guides/database/secure-data and https://supabase.com/docs/guides/database/postgres/row-level-security.

This document is not a full penetration test, security certification, or assurance that the project is safe for a live restaurant.
