# How Artisan AI works

The React web app and Expo app call one FastAPI backend. The web app uses same-origin /api requests. Vite proxies development requests to port 8000. The native app uses EXPO_PUBLIC_API_URL. Development uses SQLite by default. Production deployments use PostgreSQL with Alembic migrations.

## Requests and permissions

| Role | Authentication path | Actions |
| --- | --- | --- |
| Buyer | /api/marketplace/auth | Browse crafts, send enquiries, create orders and follow delivery |
| Artisan | /api/studio/auth | Manage listings, prices, customer orders and offline drafts |
| Admin | /api/admin/auth | Review artisans and listings, check system status |

The backend checks the token domain, role and record ownership. Hiding a button in the client does not grant or revoke permissions. The web app keeps one role active at a time. Each artisan has a separate local queue for unfinished work.

## Catalog and order flow

1. In the [phone studio](phone-studio.md), an artisan can type or speak to collect listing details. Guided turns and arithmetic work locally on the server. An optional provider can help with free-form questions.
2. The artisan reviews photos, stock, costs and suggested prices. The catalog draft is separate from the trained demand model in backend/ml.
3. Admin review controls publication. A published craft can be opened from a shared #craft-ID link. External sandbox checks do not send a real network listing.
4. A cash-on-delivery checkout creates an order for each successfully submitted item. The server controls prices, stock and allowed status updates. The seller packs and ships each order, then marks it delivered.
5. The seller dashboard uses delivered orders to calculate sales. Cost-based profit is an estimate.

## Developer references

Start the [development API](setup.md#terminal-1) and visit [the generated API reference](http://127.0.0.1:8000/docs) for the current endpoints and payloads. The backend disables interactive documentation in production.

- [Backend modules](backend-app.md)
- [Native API calls](../mobile/docs/API_MAPPING.md)
- [Release checks](production-readiness.md)
