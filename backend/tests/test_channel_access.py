"""Channel checks must respect the listing owner and approval state."""
from backend.app.models import Product
from backend.tests.conftest import make_artisan_via_admin, make_buyer


def test_channel_permissions(client, admin_headers, db):
    product = db.query(Product).filter_by(status="PUBLISHED").first()
    payload = {"product_id": product.id, "channel_name": "INTERNAL"}
    assert client.post("/api/channels/publish", json=payload).status_code in (401, 403)
    buyer = make_buyer(client)[-1]
    for headers in (buyer, admin_headers):
        assert client.get("/api/channels/list", headers=headers).status_code == 403
        assert client.post("/api/channels/publish", json=payload, headers=headers).status_code == 403
    other = make_artisan_via_admin(client, admin_headers)[-1]
    assert client.post("/api/channels/publish", json=payload, headers=other).status_code == 404


def test_channel_checks_require_approval(client, artisan_headers, db):
    product = db.query(Product).filter_by(status="PUBLISHED").first()
    payload = {"product_id": product.id, "channel_name": "EXPORT_HUB_SANDBOX"}
    url = "/api/channels/publish"
    response = client.post(url, json=payload, headers=artisan_headers)
    assert response.status_code == 200
    assert response.json()["is_mock"] is True
    product.status = "PENDING_APPROVAL"
    db.commit()
    assert client.post(url, json=payload, headers=artisan_headers).status_code == 400
