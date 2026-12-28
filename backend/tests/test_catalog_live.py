from datetime import datetime, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.routes import catalog_live

client = TestClient(app)
endpoint = "/api/ai/live-session"


def test_live_requires_artisan_and_language(admin_headers, artisan_headers):
    assert client.post(endpoint, json={"language": "en"}).status_code in (401, 403)
    assert client.post(endpoint, json={"language": "en"}, headers=admin_headers).status_code == 403
    assert client.post(endpoint, json={"language": "other"}, headers=artisan_headers).status_code == 422


def test_live_scopes_ticket_to_artisan_interaction(monkeypatch, artisan_headers):
    monkeypatch.setattr(catalog_live.config, "GEMINI_API_KEY", "server-only")
    calls = []

    async def post(self, url, *, json):
        assert self.headers["x-goog-api-key"] == "server-only"
        calls.append((url, json))
        data = {"id": "session-1"} if len(calls) == 1 else {"auth_token": "auth_tokens/short"}
        return httpx.Response(200, request=httpx.Request("POST", url), json=data)

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    result = client.post(endpoint, headers=artisan_headers, json={"language": "te", "model": "ignored"})
    assert result.status_code == 200
    assert result.json() == {"interaction_id": "session-1", "auth_token": "auth_tokens/short"}
    assert "no-store" in result.headers["cache-control"]
    (create_url, config), (grant_url, expiry) = calls
    assert create_url == catalog_live.INTERACTIONS
    assert config["model"] == "gemini-live-1" and config["store"] is False
    assert config["generation_config"]["thinking_level"] == "minimal"
    assert config["generation_config"]["speech_config"][0]["language"] == "te-IN"
    assert [t["name"] for t in config["tools"]] == ["update_craft", "finish_interview"]
    props = config["tools"][0]["parameters"]["properties"]
    assert {"product_name", "materials", "craft_details", "material_cost", "labour_cost", "packaging_cost", "other_cost", "selling_price"} <= set(props)
    assert grant_url == create_url + "/session-1/auth_tokens"
    lifespan = datetime.fromisoformat(expiry["expire_time"]) - datetime.now(timezone.utc)
    assert 0 < lifespan.total_seconds() <= 60


@pytest.mark.parametrize("status,expected", [(403, 502), (429, 429), (200, 502)])
def test_live_errors_never_expose_provider_secrets(monkeypatch, artisan_headers, status, expected):
    monkeypatch.setattr(catalog_live.config, "GEMINI_API_KEY", "server-only")

    async def post(self, url, **kwargs):
        return httpx.Response(status, request=httpx.Request("POST", url), json={"error": "server-only"})

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    result = client.post(endpoint, headers=artisan_headers, json={"language": "hi"})
    assert result.status_code == expected
    assert "server-only" not in result.text


def test_live_not_configured(monkeypatch, artisan_headers):
    monkeypatch.setattr(catalog_live.config, "GEMINI_API_KEY", "")
    assert client.post(endpoint, headers=artisan_headers, json={"language": "ta"}).status_code == 503


extract_endpoint = "/api/ai/extract-live-draft"


def test_extract_requires_artisan_and_short_circuits_empty(monkeypatch, admin_headers, artisan_headers):
    monkeypatch.setattr(catalog_live.config, "GEMINI_API_KEY", "server-only")
    assert client.post(extract_endpoint, json={"language": "te"}).status_code in (401, 403)
    assert client.post(extract_endpoint, json={"language": "te"}, headers=admin_headers).status_code == 403
    res = client.post(extract_endpoint, json={"language": "te", "transcript": [], "notes": "   "}, headers=artisan_headers)
    assert res.status_code == 200
    assert res.json() == {"product_name": None, "materials": None, "craft_details": None, "costs": {}}
    assert "no-store" in res.headers["cache-control"]


def test_extract_sanitizes_response_strips_fences_and_falls_back(monkeypatch, artisan_headers):
    monkeypatch.setattr(catalog_live.config, "GEMINI_API_KEY", "server-only")
    monkeypatch.setattr(catalog_live.config, "GEMINI_MODEL", "model-a")
    monkeypatch.setattr(catalog_live.config, "GEMINI_FALLBACK_MODELS", ["model-b"])
    calls = []

    async def post(self, url, *, json):
        assert self.headers["x-goog-api-key"] == "server-only"
        calls.append(url)
        if "model-a" in url:
            return httpx.Response(404, request=httpx.Request("POST", url), json={"error": "not found"})
        payload = (
            "```json\n"
            '{"product_name": " Flower Basket ", "materials": "Plastic, Wire", '
            '"craft_details": "Handmade plastic flower basket.", '
            '"material_cost": "₹100", "labour_cost": 200, "packaging_cost": -10, '
            '"other_cost": "bad", "selling_price": "410"}\n'
            "```"
        )
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={"candidates": [{"content": {"parts": [
                {"text": "thinking...", "thought": True},
                {"text": payload},
            ]}}]},
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    res = client.post(
        extract_endpoint,
        headers=artisan_headers,
        json={
            "language": "te",
            "transcript": [
                {"role": "model", "text": "Em chesaru?"},
                {"role": "user", "text": "Nen plastic tho flower basket chesa."},
            ],
        },
    )
    assert res.status_code == 200
    assert len(calls) == 2
    assert res.json() == {
        "product_name": "Flower Basket",
        "materials": ["Plastic", "Wire"],
        "craft_details": "Handmade plastic flower basket.",
        "costs": {"material": 100.0, "labour": 200.0, "selling_price": 410.0},
    }


def test_extract_errors_never_expose_secrets(monkeypatch, artisan_headers):
    monkeypatch.setattr(catalog_live.config, "GEMINI_API_KEY", "server-only")
    monkeypatch.setattr(catalog_live.config, "GEMINI_MODEL", "model-a")
    monkeypatch.setattr(catalog_live.config, "GEMINI_FALLBACK_MODELS", [])

    async def post(self, url, **kwargs):
        return httpx.Response(500, request=httpx.Request("POST", url), json={"error": "server-only"})

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    res = client.post(extract_endpoint, headers=artisan_headers, json={"language": "te", "notes": "plastic basket"})
    assert res.status_code == 502
    assert "server-only" not in res.text

