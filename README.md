# Lime POS (Phase 1: POS only)

Monorepo: `packages/shared` (types, money, permissions) · `apps/api` (Express) · `apps/web` (React + Vite).

## Run locally
```
npm install
npm run dev:api     # :8080, in-memory data + demo products, dev tokens
npm run dev:web     # :5173, proxies /api to the API
npm test            # shared + api + web (outbox)
```
Sign in from the demo picker (Kofi, Ama, Chef Yaw, Mary).

## Built so far
- Roles (owner/manager/attendant/kitchen) enforced server-side; business data isolated per tenant.
- Orders: totals computed on the server, attendant taken from the session (never the request), stock checked and decremented, idempotent by `clientRef`.
- Payments: append-only log (cash/MoMo/card), refunds as separate entries (manager only), cash change handled.
- Kitchen flow with enforced status transitions; manager void restores stock and logs an issue.
- Reports: attendant performance (orders, revenue, avg ticket, table cycle, edits, issue rate) and delayed orders (30 min).
- Web: counter/table order screen, kitchen display, manager dashboard, offline outbox with automatic replay.
- Phase 2 foundations: `costPrice` on products, immutable payment log.

## Not built yet (next)
- Firebase wiring: `FirestoreRepo` is written but untested against a real project; Auth custom claims and security rules needed.
- Payment gateways (Paystack, Flutterwave, Hubtel), SMS (Africa's Talking), real-time updates (polling today).
- Product/staff admin screens, invoicing, branding editor, packages/entitlements, Lime Hub, React Native app.
- Offline outbox uses localStorage; move to IndexedDB before production.
- Dev-mode tokens (`dev:...`) are disabled when `NODE_ENV=production`.
