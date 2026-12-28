"""Regression coverage for authenticated conversation, moderation and seller summaries."""
import base64
import io
from decimal import Decimal

import pytest
from PIL import Image

from backend.app.models import Order, Product
from backend.app.services import studio_assistant as studio
from backend.tests.conftest import make_buyer, make_artisan_via_admin

TURN = "/api/ai/studio-turn"
SUMMARY = "/api/ai/studio-summary"


def turn(client, headers, message, **kw):
    response = client.post(TURN, headers=headers, json={"message": message, **kw})
    assert response.status_code == 200, response.text[:300]
    return response.json()


def test_require_seller(client, admin_headers):
    buyer = make_buyer(client)[-1]
    for headers in [{}, admin_headers, buyer]:
        assert client.get(SUMMARY, headers=headers).status_code in (401, 403)
        assert client.post(TURN, headers=headers, json={"message":"orders"}).status_code in (401,403)


def test_telugu_guided_followups_and_costs(client, artisan_headers, db):
    count = db.query(Product).count()
    a = turn(client, artisan_headers, "కలంకారీ చీర")
    assert "పదార్థాలు" in a["reply"]
    b = turn(client, artisan_headers, "పత్తి", draft=a["draft"])
    c = turn(client, artisan_headers, "స్కిప్", draft=b["draft"])
    assert c["skipped"] == ["story"]
    d = turn(client, artisan_headers, "4 పీసులు", draft=c["draft"], skipped=c["skipped"])
    assert d["draft"]["stock"] == 4
    e = turn(client, artisan_headers, "material 500 labour 300 packing 100 other 0 price 1,350, labham entha?",
             draft=d["draft"], skipped=d["skipped"])
    assert all(x in e["reply"] for x in ["₹900", "₹1,080", "₹450"])
    assert e["draft"]["title"] == "కలంకారీ చీర"
    f = turn(client, artisan_headers, "stock 0", draft=e["draft"], skipped=e["skipped"])
    assert f["draft"]["stock"] == 0 and f["draft"]["materials"] == "పత్తి"
    assert db.query(Product).count() == count


def test_sales_are_private_and_exclude_pending_cancelled_refunded(client, artisan_headers, admin_headers, db):
    other = make_artisan_via_admin(client,admin_headers)[-1]
    product = db.query(Product).first()
    product.material_cost = 100
    product.labour_cost = 25
    product.packaging_cost = product.other_cost = 0
    for state,payment in [("DELIVERED","VERIFIED"),("DELIVERED","REFUNDED"),("CANCELLED","UNPAID"),
                          ("PENDING_PAYMENT","UNPAID"),("CONFIRMED","UNPAID"),("SHIPPED","VERIFIED")]:
        db.add(Order(product_id=product.id, buyer_name="Test private name", quantity=2, unit_price=250,
                     total_price=500, delivery_address="Private address", status=state, payment_status=payment))
    db.commit()
    own = client.get(SUMMARY, headers=artisan_headers).json()
    assert own["open_orders"] == 2 and own["delivered"] == 1
    assert Decimal(str(own["sales"])) == 500 and Decimal(str(own["estimated_profit"])) == 250
    dashboard = client.get("/api/seller/dashboard",headers=artisan_headers).json()
    assert float(dashboard["total_revenue"]) == 500 and dashboard["units_sold"] == 2
    alt = client.get(SUMMARY,headers=other).json()
    assert alt["open_orders"] == alt["delivered"] == 0 and float(alt["sales"]) == 0
    msg = turn(client,artisan_headers,"naa orders enni?",language="en",use_ai=True)
    assert msg["source"] == "records" and "₹500" in msg["reply"] and "private" not in msg["reply"].lower()
    product.material_cost = product.labour_cost = 0
    db.commit()
    assert client.get(SUMMARY, headers=artisan_headers).json()["estimated_profit"] is None


def test_ai_is_optional_and_validates_changes(client,artisan_headers,monkeypatch):
    calls=[]
    async def fake(req):
        calls.append(req)
        if req.message == "bad":
            return {"reply":"oops","changes":{"stock":-1, "seller_id":12}}
        return {"reply":"Tell me about your work.","changes":{"materials":"cotton", "title":None}}
    monkeypatch.setattr(studio.config,"GEMINI_API_KEY","unit-test")
    monkeypatch.setattr(studio,"gemini_turn",fake)
    draft=turn(client,artisan_headers,"Handmade scarf")["draft"]
    assert not calls
    a=turn(client,artisan_headers,"cotton",use_ai=True,draft=draft,
           history=[{"role":"assistant","text":"Which materials?"}])
    assert calls[0].history[0].text == "Which materials?"
    assert a["source"]=="gemini" and a["draft"]["materials"]=="cotton" and a["draft"]["title"]=="Handmade scarf"
    b=turn(client,artisan_headers,"bad",use_ai=True,draft=draft)
    assert b["source"]=="unavailable" and b["draft"]==draft
    monkeypatch.setattr(studio.config,"GEMINI_API_KEY","")
    c=turn(client,artisan_headers,"unstructured text",use_ai=True,draft=draft)
    assert c["source"]=="unavailable" and c["draft"]==draft


@pytest.mark.parametrize("invalid",[{"draft":{"stock":1.5}}, {"draft":{"price":-1}}, {"seller_id":999},
                                    {"photo":"https://example.invalid/img"}, {"message":" "*5},
                                    {"history":[{"role":"user","text":"x"}]*11}])
def test_bounds(client,artisan_headers,invalid):
    assert client.post(TURN,headers=artisan_headers,json={"message":"hello",**invalid}).status_code == 422


def test_gallery_is_validated_and_moderated(client, artisan_headers):
    img = io.BytesIO()
    Image.new("RGB",(10,10),"green").save(img,"JPEG")
    jpeg = "data:image/jpeg;base64,"+base64.b64encode(img.getvalue()).decode()
    process = client.post("/api/ai/process-catalog",headers=artisan_headers,json={
        "artisan_facts":{"product_name":"Teak Wood Chair","craft_type":"Woodwork","materials":["Teak Wood"],
                         "handmade":True,"making_time":"3 days","artisan_story":"Handcarved wood",
                         "special_characteristics":"Polished"},
        "material_cost":500,"labour_cost":300})
    assert process.status_code == 200
    body = dict(draft_token=process.json()["draft_token"],title="Teak Wood Chair",category="Woodwork",
                materials="Teak Wood",price=1000,stock=0,image_url=jpeg,status="PUBLISHED")
    url = "/api/ai/approve-and-publish"
    for bad in [[jpeg]*4,["data:image/jpeg;base64,AAAA"]]:
        assert client.post(url,headers=artisan_headers,json={**body,"secondary_images":bad}).status_code == 422
    created = client.post(url,headers=artisan_headers,json={**body,"secondary_images":[jpeg]*3})
    assert created.status_code == 201, created.text[:200]
    p=created.json()
    assert p["stock"] == 0 and p["secondary_images"] == [jpeg]*3 and p["status"] == "PENDING_APPROVAL"
    assert all(item["id"]!=p["id"] for item in client.get("/api/products?status=PUBLISHED").json())
    assert "secondary_images" not in client.get("/api/products",headers=artisan_headers).json()[0]
    assert client.get("/api/products/"+str(p["id"])).status_code == 404
    assert client.get("/api/products/"+str(p["id"]),headers=artisan_headers).json()["secondary_images"] == [jpeg]*3


def test_gemini_request_and_fallback_model(client, artisan_headers, monkeypatch):
    import json
    import httpx

    attempts = []
    def reply(request):
        attempts.append(request.url.path)
        assert request.headers["x-goog-api-key"] == "mock-key"
        assert "mock-key" not in str(request.url)
        body = json.loads(request.content)
        parts = body["contents"][0]["parts"]
        assert json.loads(parts[0]["text"])["message"] == "I made a cotton scarf"
        assert "photo" not in json.loads(parts[0]["text"])
        assert parts[1]["inline_data"]["mime_type"] == "image/jpeg"
        if len(attempts)==1:
            return httpx.Response(404)
        data = {"reply":"How did you make it?", "changes":{"title":"Scarf","materials":"Cotton"}}
        return httpx.Response(200,json={"candidates":[{"content":{"parts":[{"text":json.dumps(data)}]}}]})

    original = httpx.AsyncClient
    monkeypatch.setattr(studio.config,"GEMINI_API_KEY","mock-key")
    monkeypatch.setattr(studio,"get_models_to_try",lambda:["one","two"])
    monkeypatch.setattr(studio.httpx,"AsyncClient",lambda **kw:original(transport=httpx.MockTransport(reply),**kw))
    jpeg = io.BytesIO()
    Image.new("RGB",(8,8),"red").save(jpeg,"JPEG")
    photo = "data:image/jpeg;base64,"+base64.b64encode(jpeg.getvalue()).decode()
    result = turn(client,artisan_headers,"I made a cotton scarf",use_ai=True,language="en",photo=photo)
    assert len(attempts)==2 and result["source"]=="gemini" and result["draft"]["title"]=="Scarf"


def test_gemini_fallback_on_400_thought_parts_and_normalization(client, artisan_headers, monkeypatch):
    import json
    import httpx

    attempts = []
    def reply(request):
        attempts.append(request.url.path)
        if len(attempts) == 1:
            return httpx.Response(400, json={"error": {"message": "bad model arg"}})
        data = {"reply": "Got it!", "changes": {"materials": ["Plastic", "Wire"], "material": "₹1,200"}}
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [
            {"text": json.dumps(data)},
            {"thought": True, "text": "internal thought"},
        ]}}]})

    original = httpx.AsyncClient
    monkeypatch.setattr(studio.config, "GEMINI_API_KEY", "mock-key")
    monkeypatch.setattr(studio, "get_models_to_try", lambda: ["bad-model", "good-model"])
    monkeypatch.setattr(studio.httpx, "AsyncClient", lambda **kw: original(transport=httpx.MockTransport(reply), **kw))
    result = turn(client, artisan_headers, "plastic basket 1200", use_ai=True, language="en")
    assert len(attempts) == 2
    assert result["source"] == "gemini"
    assert result["draft"]["materials"] == "Plastic, Wire"
    assert Decimal(str(result["draft"]["material"])) == Decimal("1200")

