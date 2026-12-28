from tests.conftest import auth_headers, register_user


def test_health_and_public_catalog(client):
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    cat = client.get("/api/v1/providers/catalog")
    assert cat.status_code == 200
    ids = {p["provider_id"] for p in cat.json()["providers"]}
    assert {"openai", "anthropic", "gemini", "deepseek", "mistral", "cohere", "groq", "openrouter"} <= ids


def test_auth_lifecycle_and_session_revocation(client):
    reg = register_user(client)
    access = reg["access_token"]
    refresh = reg["refresh_token"]

    me = client.get("/api/v1/auth/me", headers=auth_headers(access))
    assert me.status_code == 200
    assert me.json()["email"] == "alice@omnibrain.dev"

    # Duplicate email rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@omnibrain.dev", "password": "StrongPass!23", "full_name": "Alice Two"},
    )
    assert dup.status_code == 409

    # Bad password rejected
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@omnibrain.dev", "password": "WrongPassword"},
    )
    assert bad.status_code == 401

    # Refresh token rotation
    rot = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert rot.status_code == 200
    new_access = rot.json()["access_token"]
    # Old refresh must fail after rotation
    old_rot = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert old_rot.status_code == 401

    # Logout revokes session
    lo = client.post("/api/v1/auth/logout", headers=auth_headers(new_access))
    assert lo.status_code == 200
    after = client.get("/api/v1/auth/me", headers=auth_headers(new_access))
    assert after.status_code == 401


def test_password_reset_flow(client):
    register_user(client, email="reset@omnibrain.dev")
    fp = client.post("/api/v1/auth/forgot-password", json={"email": "reset@omnibrain.dev"})
    assert fp.status_code == 200
    tok = fp.json()["dev_reset_token"]
    assert tok

    rp = client.post("/api/v1/auth/reset-password", json={"token": tok, "new_password": "NewStrongPassword!99"})
    assert rp.status_code == 200

    # Token cannot be reused
    rp2 = client.post("/api/v1/auth/reset-password", json={"token": tok, "new_password": "AnotherPassword!99"})
    assert rp2.status_code == 400

    # Login with new password succeeds
    login = client.post("/api/v1/auth/login", json={"email": "reset@omnibrain.dev", "password": "NewStrongPassword!99"})
    assert login.status_code == 200


def test_provider_credential_encryption_and_no_leak(client):
    reg = register_user(client)
    hdr = auth_headers(reg["access_token"])
    secret = "sk-test-super-secret-value-123456789"

    save = client.put("/api/v1/providers/openai/credential", headers=hdr, json={"api_key": secret})
    assert save.status_code == 200
    assert secret not in save.text

    listing = client.get("/api/v1/providers", headers=hdr)
    assert listing.status_code == 200
    assert secret not in listing.text
    openai_entry = next(p for p in listing.json()["providers"] if p["provider_id"] == "openai")
    assert openai_entry["configured"] is True
    assert openai_entry["credential_source"] == "user"

    # Delete credential
    dele = client.delete("/api/v1/providers/openai/credential", headers=hdr)
    assert dele.status_code == 200


def test_authorization_isolation_between_users(client, monkeypatch):
    from app.core.config import get_settings
    monkeypatch.setattr(get_settings(), "OPENAI_API_KEY", "")
    u1 = register_user(client, email="user1@test.dev", name="User One")
    u2 = register_user(client, email="user2@test.dev", name="User Two")
    h1 = auth_headers(u1["access_token"])
    h2 = auth_headers(u2["access_token"])

    # User 1 creates a playground session (unconfigured models return honest unconfigured status)
    s1 = client.post(
        "/api/v1/sessions/execute",
        headers=h1,
        json={
            "prompt": "Compare PostgreSQL and MySQL indexing strategies.",
            "models": [{"provider_id": "openai", "model_id": "gpt-4o-mini"}],
        },
    )
    assert s1.status_code == 201
    sid = s1.json()["id"]
    assert s1.json()["responses"][0]["status"] == "unconfigured"

    # User 2 cannot access or delete User 1's session
    assert client.get(f"/api/v1/sessions/{sid}", headers=h2).status_code == 404
    assert client.delete(f"/api/v1/sessions/{sid}", headers=h2).status_code == 404

    # User 1 creates a research project; User 2 cannot access it
    rp = client.post(
        "/api/v1/research",
        headers=h1,
        json={"title": "Secret Study", "question": "Does caching reduce tail latency?"},
    )
    assert rp.status_code == 201
    rid = rp.json()["id"]
    assert client.get(f"/api/v1/research/{rid}", headers=h2).status_code == 404
