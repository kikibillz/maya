# Meridian Audit Visitor Analytics Security Specification

## 1. Data Invariants
1. **Strict Admin-Only Visibility**: No unauthenticated visitor or non-admin user may ever read (`get` or `list`) `site_visitors`, `site_daily_stats`, or `site_events`. Only verified `odunayoopamiju@gmail.com` (`email_verified == true`) holds read and delete privileges.
2. **Cookie Visitor ID Integrity**: A `site_visitors/{visitorId}` document must satisfy `data.visitorId == visitorId`, match `^[a-zA-Z0-9_-]{8,64}$`, retain an immutable `firstSeenAt`, and only increment counters (`visitCount`, `pageViews`, `auditCount`) monotonically by `0` or `+1` per request with server timestamp `lastSeenAt == request.time`.
3. **Daily Rollup Monotonicity**: A `site_daily_stats/{dayKey}` document must match `YYYY-MM-DD`, initialize counters to `0` or `1` on creation, and only increment counters by `0` or `+1` per update with `updatedAt == request.time`.
4. **Immutable Append-Only Events**: A `site_events/{eventId}` record requires server timestamp `createdAt == request.time` and rejects all client `update` operations.

## 2. Adversarial Payloads Blocked by Rules
1. Unauthenticated `list` on `site_visitors` -> `PERMISSION_DENIED`
2. Non-admin signed-in user `get` on `site_daily_stats/2026-12-11` -> `PERMISSION_DENIED`
3. Spoofed admin token with `email == 'odunayoopamiju@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`
4. `site_visitors` create with shadow field `{ isAdmin: true }` -> `PERMISSION_DENIED`
5. `site_visitors` update attempting to decrement `visitCount` or jump by `+500` -> `PERMISSION_DENIED`
6. `site_visitors` update modifying `firstSeenAt` -> `PERMISSION_DENIED`
7. `site_visitors` create with mismatched `visitorId` vs document ID -> `PERMISSION_DENIED`
8. `site_visitors` create with 1KB+ `hostOrigin` string -> `PERMISSION_DENIED`
9. `site_daily_stats` create with `dayKey: "invalid"` -> `PERMISSION_DENIED`
10. `site_daily_stats` update forging past `updatedAt` timestamp -> `PERMISSION_DENIED`
11. `site_events` update attempting to alter `eventType` -> `PERMISSION_DENIED`
12. `site_events` create with invalid `deviceType: "robot"` -> `PERMISSION_DENIED`
