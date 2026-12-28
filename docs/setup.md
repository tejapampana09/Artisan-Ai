# Local setup

Use Python 3.12. Building the web or native app from source also needs Node 24. Run commands from the project root with no production credentials or database variables set. The default local database is SQLite.

## Packaged demo

The demo download includes a web build in frontend/dist. Git tracks the source only. On a fresh clone, the Windows launcher builds the web app automatically. On macOS or Linux, build it once before launching a fresh clone.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
```

Skip those two commands when the ZIP already contains frontend/dist/index.html. Python 3.12 and an internet connection for the first dependency installation are required. On Windows, double-click Launch-Demo.cmd from the extracted folder. On macOS or Linux, in the project root run

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python start_demo.py
```

The launcher prints a new local URL, a temporary password and the sign-in links for three accounts. Use the account icon at #shop with buyer@example.test, the studio sign-in at #studio with artisan@example.test, and the console at #admin with admin@example.test. Sign out before switching roles. A separate private browser window is useful for testing as a second person.

Try Ask AI at phone width, type “Kalamkari saree” and answer the materials question. Try placing a cash-on-delivery order from the buyer account and opening it in the seller account. All orders in this mode are examples. Close the server with Ctrl+C. Each new run uses a new temporary SQLite database. Do not use real personal data in the demo.

The launcher disables live AI and payments. It does not use the normal project database. Maps, externally hosted pictures and browser speech recognition can still require internet access. Four example photos are stored in docs/demo. If you edit the web code, run npm ci and npm run build inside frontend to refresh the packaged build, or use the two-terminal development workflow below.

## Optional Gemini setup

1. Extract the project to your own laptop. Get an API key for your intended project in [Google AI Studio](https://aistudio.google.com/apikey). For a free demo, check that the project is on the Free tier. The test uses a small amount of that project's quota.
2. On Windows, double-click **Setup-Gemini.cmd** in the Artisan-AI folder. On macOS or Linux, run `python3 -I -B setup_gemini.py` in the project root. The helper uses standard Python and does not install packages.
3. Paste only the key at the hidden prompt and press Enter. The helper sends one small, fixed JSON request to the Gemini API on Google's server. No seller data goes into the test.
4. **Gemini OK** means the requested model replied and the key is set in this local project's .env. The private file stores the key in plain text. Keep it on your machine, out of chat, Git and shared ZIP files. Setup leaves a different existing key untouched.
5. Follow the server instructions below or restart the running backend. In the phone seller view, open **Ask AI**, enable **Use Gemini** and try “I made a cotton scarf. What should I describe first?” A Gemini reply is labelled in the web chat. Price or order shortcuts can answer from local calculations and records.

If setup fails, send only the short status line for support. A local setup does not change a deployed server. On a hosted backend, add GEMINI_API_KEY in that host's private environment settings and restart the service.

## Terminal 1

Create a Python environment with `python -m venv .venv`. Activate it with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` in Windows PowerShell.

```sh
python -m pip install -r requirements-dev.txt
python full_system_audit.py
python -m alembic upgrade head
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

The smoke check starts a separate temporary SQLite database. It does not log in, reset passwords, publish products or place orders.

## Terminal 2

```sh
cd frontend
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:5173/). Choose a language, then try **Shop crafts** and **Sell your craft**. A fresh store has no listings or default users. Register a local account to explore account features. To create a development artisan explicitly, set DEV_ARTISAN_PASSWORD to a unique local value of at least 12 characters and run `python -m backend.scripts.seed_dev` from the root after migrations.

Live AI, payment, map and other third-party integrations may need provider configuration. The included screenshots use English and skip the first-run splash.

## Checks

From the root with the Python environment active, run `python -m pytest backend/tests -q`. Inside frontend run `npm test`, `npm run lint` and `npm run build`. For mobile use `npm ci`, `npm test` and `npm run typecheck` in mobile. See [mobile setup](../mobile/README.md) for device instructions.
