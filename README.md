# Artisan AI

Artisans use voice, text and photos to create product listings. Buyers can discover crafts, contact makers and track orders. An admin reviews listings before publication.

## Run the demo

Use Python 3.12. A fresh Git clone also needs Node 24. On Windows, open **Launch-Demo.cmd**. On macOS and Linux, follow [local setup](docs/setup.md#packaged-demo).

The terminal prints a local URL and a new temporary password. Choose a language and sign in with one of these accounts. Sign out before switching roles.

| Role | Account | Try this |
| --- | --- | --- |
| Buyer | buyer@example.test | Open the shop and place a sample order |
| Seller | artisan@example.test | Open the studio at phone width and ask about pricing |
| Admin | admin@example.test | Review the pending listing in the admin console |

The demo uses sample data and guided chat. Stopping the server removes the temporary database. Use [development setup](docs/setup.md#terminal-1) for persistent data or [Gemini setup](docs/setup.md#optional-gemini-setup) for live AI.

## Project guide

| Folder | Contents |
| --- | --- |
| frontend | React web app, desktop layout and phone layout below 768 px |
| backend | FastAPI, database migrations, ML model, tests and deployment utilities |
| mobile | [Native Expo app](mobile/README.md), mobile tests and Android build project |
| docs | [Architecture](docs/architecture.md), [phone studio](docs/phone-studio.md), setup and release notes |

## Before publishing

Run the [project checks](docs/setup.md#checks) and review [deployment requirements](docs/production-readiness.md). The workflows on main can migrate the configured database, trigger a Render deployment and publish an Android build. Keep credentials, build output and local databases out of Git.
