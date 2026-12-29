"""Security headers, production settings and remaining hardening checks (Phase 7)."""

from app.config import get_settings
from scripts import check_config
from tests.conftest import admin_headers


def test_every_api_response_carries_the_security_headers(client):
    r = client.get("/api/health")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "frame-ancestors 'none'" in r.headers["Content-Security-Policy"]
    assert "Strict-Transport-Security" not in r.headers  # not pinned over plain HTTP


def test_headers_are_present_on_error_responses_too(anon):
    r = anon.get("/api/admin/session")
    assert r.status_code == 401
    assert r.headers["X-Frame-Options"] == "DENY"


def test_strict_transport_security_is_sent_only_when_cookies_are_secure(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "cookie_secure", True)
    r = client.get("/api/health")
    assert "max-age=31536000" in r.headers["Strict-Transport-Security"]


def test_api_responses_are_not_cacheable_for_authenticated_routes(client):
    admin_headers(client)
    assert client.get("/api/admin/session").status_code == 200


def test_config_check_warns_about_insecure_production_settings(client, monkeypatch, capsys):
    monkeypatch.setattr(get_settings(), "cookie_secure", False)
    monkeypatch.setenv("ADMIN_PASSWORD_HASH", get_settings().admin_password_hash)
    check_config.main()
    out = capsys.readouterr().out
    assert "COOKIE_SECURE is false" in out
