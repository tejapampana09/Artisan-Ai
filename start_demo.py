"""Run the packaged web app and API together on a fresh, local-only demo."""
import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import secrets
import socket
from tempfile import TemporaryDirectory
import webbrowser

ROOT = Path(__file__).resolve().parent


def populate(session, password):
    from backend.app.models import User, Product, Order, Enquiry
    from backend.app.services.auth import hash_password

    users = {}
    for name, role in (("Meera Rao", "ARTISAN"), ("Teja", "BUYER"), ("Demo Admin", "ADMIN")):
        users[role] = User(
            name=name, role=role, email=f"{role.lower()}@example.test",
            hashed_password=hash_password(password), status="ACTIVE", token_version=1,
            craft="Kalamkari", location="Machilipatnam, Andhra Pradesh",
            latitude=16.18, longitude=81.13, state="Andhra Pradesh",
            district="Krishna", craft_cluster="Machilipatnam",
            verification_status="VERIFIED_ARTISAN" if role == "ARTISAN" else "PROFILE_COMPLETE",
        )
        session.add(users[role])
    session.flush()
    catalog = [
        ("Floral still life", "Painting", "Oil on canvas", 1250, 3,
         "A hand-painted floral study with layered, textured brushwork."),
        ("Painted toy collection", "Toys", "Wood, natural colours", 780, 1,
         "A colourful set of small wooden figures, painted by hand."),
        ("Stoneware tea set", "Pottery", "Clay, glaze", 960, 2,
         "A matching set of cups with a warm ivory glaze, made in small batches."),
        ("Plum silk saree", "Textiles", "Silk, zari", 3200, 0,
         "A rich plum weave with a detailed gold border, finished on a traditional handloom."),
        ("Festive zari saree", "Textiles", "Silk, zari", 3200, 0,
         "A festive silk sari with a handwoven border."),
    ]
    products = []
    for index, (title, category, materials, price, photo, description) in enumerate(catalog):
        pending = index == len(catalog) - 1
        product = Product(
            title=title, category=category, materials=materials, price=price, stock=5,
            craft_story=description, description=description,
            region_of_origin="Andhra Pradesh", production_time_days=8,
            status="PENDING_APPROVAL" if pending else "PUBLISHED",
            verification_status="PENDING_VERIFICATION" if pending else "VERIFIED",
            material_cost=price * .38, labour_cost=price * .28,
            packaging_cost=50, min_margin_pct=.20, image_url=f"/demo-media/sample{photo}.jpg",
            seller_id=users["ARTISAN"].id,
            published_at=None if pending else datetime.now(timezone.utc),
        )
        products.append(product)
        session.add(product)
    session.flush()
    buyer = users["BUYER"]
    for product, status in ((products[3], "DELIVERED"), (products[0], "CONFIRMED")):
        session.add(Order(
            user_id=buyer.id, product_id=product.id, buyer_name=buyer.name, quantity=1,
            unit_price=product.price, total_price=product.price, payment_method="COD",
            delivery_address="Demo address, Kakinada", status=status,
            payment_status="VERIFIED" if status == "DELIVERED" else "UNPAID",
        ))
    session.add(Enquiry(
        user_id=buyer.id, product_id=products[2].id, buyer_name=buyer.name,
        buyer_phone="0000000000", quantity=1, message="Is this available in a smaller size?",
    ))
    session.commit()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true", help="Print the URL without opening a tab.")
    args = parser.parse_args()
    web = ROOT / "frontend" / "dist"
    if not (web / "index.html").is_file() or not (web / "assets").is_dir():
        raise SystemExit("In frontend, run npm ci and npm run build first.")
    with TemporaryDirectory(prefix="artisan-demo-") as tmp:
        db = Path(tmp) / "demo.db"
        os.environ.update(
            ENVIRONMENT="development", DEMO_MODE="true", PYTHON_DOTENV_DISABLED="1",
            DATABASE_URL=f"sqlite:///{db.as_posix()}", JWT_SECRET_KEY=secrets.token_urlsafe(48),
            GEMINI_API_KEY="", GOOGLE_API_KEY="", MARKET_RESEARCH_PROVIDER="NONE",
            RAZORPAY_KEY_ID="", RAZORPAY_KEY_SECRET="", FCM_SERVER_KEY="",
            ONDC_PROTOTYPE_ENABLED="false",
        )
        import uvicorn
        from fastapi.staticfiles import StaticFiles
        from starlette.responses import FileResponse
        from starlette.applications import Starlette
        from backend.app.main import app
        from backend.app.database import Base, SessionLocal, engine

        if engine.url.get_backend_name() != "sqlite" or Path(engine.url.database).resolve() != db.resolve():
            raise SystemExit("Demo needs an isolated SQLite database.")
        password = "Demo9-" + secrets.token_urlsafe(10)
        try:
            Base.metadata.create_all(engine)
            with SessionLocal() as session:
                populate(session, password)
            site = Starlette()
            site.mount("/demo-media", StaticFiles(directory=ROOT / "docs" / "demo"), name="examples")
            # The download stores logos and icons only once, alongside the web source.
            async def homepage(request):
                return FileResponse(web / "index.html")

            site.add_route("/", homepage)
            site.add_route("/index.html", homepage)
            site.mount("/assets", StaticFiles(directory=web / "assets"), name="bundle")
            site.mount("/", StaticFiles(directory=ROOT / "frontend" / "public"), name="public")

            async def demo(scope, receive, send):
                # The API normalizes every incoming path. Keep static paths out of it.
                api_request = scope.get("path", "").startswith(("/api/", "/docs", "/openapi.json"))
                handler = app if scope["type"] != "http" or api_request else site
                await handler(scope, receive, send)

            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                sock.listen()
                url = f"http://127.0.0.1:{sock.getsockname()[1]}/"
                print(f"Artisan AI demo   {url}")
                for role, route in (("buyer", "shop"), ("artisan", "studio"), ("admin", "admin")):
                    print(f"{role + '@example.test':24} {url}#{route}")
                print(f"Temporary password for all three accounts   {password}", flush=True)
                print("Switch roles by signing out. Ctrl+C stops the demo and removes the demo database.", flush=True)
                if not args.no_browser:
                    webbrowser.open(url)
                uvicorn.Server(uvicorn.Config(demo, log_level="warning")).run(sockets=[sock])
        finally:
            engine.dispose()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
