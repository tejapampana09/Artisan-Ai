"""Local smoke test. No network requests or persistent database writes."""
import os
import tempfile
from pathlib import Path


def main():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(ENVIRONMENT="test", DATABASE_URL=f"sqlite:///{Path(tmp) / 'smoke.db'}",
                          DEMO_MODE="true", GEMINI_API_KEY="")
        from fastapi.testclient import TestClient
        from backend.app.main import app
        from backend.app.database import engine

        try:
            with TestClient(app) as client:
                for route, key, expected in [
                    ("/api/health", "status", "ok"),
                    ("/api/ready", "database", "connected"),
                    ("/api/products?status=PUBLISHED", None, None),
                ]:
                    response = client.get(route)
                    response.raise_for_status()
                    data = response.json()
                    if key is None:
                        if not isinstance(data, list):
                            raise ValueError("Expected product list")
                    elif data.get(key) != expected:
                        raise ValueError(f"Unexpected {key} on {route}")
                    print("PASS", route)
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
