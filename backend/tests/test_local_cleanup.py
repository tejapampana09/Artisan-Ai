from backend.app.models import User
from backend.app.services.auth import hash_password


def test_admin_only_accepts_the_stored_password(client, db):
    admin = db.query(User).filter_by(role="ADMIN").one()
    admin.hashed_password = hash_password("password123")
    db.commit()
    response = client.post("/api/admin/auth/login", json={
        "email_or_phone": admin.email, "password": "admin123"
    })
    assert response.status_code == 401


def test_local_smoke_run_uses_a_temporary_database(tmp_path):
    import os
    from pathlib import Path
    import subprocess
    import sys

    target = tmp_path / "unused.db"
    script = Path(__file__).resolve().parents[2] / "full_system_audit.py"
    result = subprocess.run(
        [sys.executable, str(script)], cwd=tmp_path,
        env={**os.environ, "DATABASE_URL": f"sqlite:///{target}"},
        capture_output=True, text=True, timeout=45, check=True,
    )
    assert result.stdout.count("PASS /api/") == 3
    assert not target.exists()


def test_custom_relative_sqlite_name_is_preserved(tmp_path):
    import os
    from pathlib import Path
    import subprocess
    import sys

    root = Path(__file__).resolve().parents[2]
    url = "sqlite:///./scratch-check.db"
    subprocess.run(
        [sys.executable, "-c", "from backend.app.config import DATABASE_URL; assert DATABASE_URL == 'sqlite:///./scratch-check.db'"],
        cwd=tmp_path, check=True, timeout=15,
        env={**os.environ, "DATABASE_URL": url, "PYTHONPATH": str(root)},
    )
