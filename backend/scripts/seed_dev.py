import os
from backend.app.config import ENVIRONMENT
from backend.app.database import SessionLocal
from backend.app.models import User
from backend.app.services.auth import hash_password

def seed_dev_data():
    """
    Explicit dev-only seed script. Uses environment variables for credentials.
    """
    if ENVIRONMENT != "development":
        raise RuntimeError("Development only")
    email = os.getenv("DEV_ARTISAN_EMAIL", "dev-artisan@artisanai.com")
    password = os.environ["DEV_ARTISAN_PASSWORD"]
    if len(password) < 12:
        raise ValueError("Use a development password of at least 12 characters")
    
    with SessionLocal() as db:
        artisan = db.query(User).filter(User.email == email).first()
        if not artisan:
            artisan = User(
                name="Dev Artisan",
                email=email,
                phone="0000000000",
                hashed_password=hash_password(password),
                role="ARTISAN",
                status="ACTIVE",
                location="Development",
                craft="Development",
                verification_status="VERIFIED_ARTISAN",
            )
            db.add(artisan)
            db.commit()
            print(f"Seeded dev artisan: {email}")
        else:
            print(f"Dev artisan already exists: {email}")

if __name__ == "__main__":
    seed_dev_data()
