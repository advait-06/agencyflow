"""
Configuration tests. They cover the two failures seen in Docker:
- CORS_ORIGINS parsing, and
- bcrypt hashes containing '$' reaching the app unchanged.
They also check the Compose layout itself so the same mistakes can't come back.
"""

import re
import shutil
import subprocess
from pathlib import Path

import bcrypt
import pytest
import yaml
from pydantic import ValidationError

from app.config import Settings, parse_cors_origins
from scripts import check_config, hash_admin_password

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
CONFIG_KEYS = [
    "ADMIN_PASSWORD_HASH", "SESSION_SECRET", "SESSION_TTL_HOURS", "CORS_ORIGINS",
    "PLATFORM_NAME", "CURRENCY", "DATABASE_URL", "WHATSAPP_SHARE_NUMBER",
]
HASH = bcrypt.hashpw(b"correct-horse-battery", bcrypt.gensalt(rounds=4)).decode()
SECRET = "a-long-random-secret-with-more-than-32-characters"


@pytest.fixture
def clean_env(monkeypatch):
    for key in CONFIG_KEYS:
        monkeypatch.delenv(key, raising=False)
    return monkeypatch


def write_env(tmp_path: Path, text: str) -> Path:
    path = tmp_path / ".env"
    path.write_text(text, encoding="utf-8")
    return path


# ---------- CORS_ORIGINS ----------

def test_cors_comma_separated_text_is_parsed_into_a_list(clean_env, tmp_path):
    env = write_env(tmp_path, f"ADMIN_PASSWORD_HASH='{HASH}'\nCORS_ORIGINS=http://localhost:5173, https://shop.example.com/,\n")
    settings = Settings(_env_file=env)
    assert settings.cors_origin_list == ["http://localhost:5173", "https://shop.example.com"]


def test_cors_line_in_the_example_file_is_valid(clean_env):
    line = next(l for l in (BACKEND / ".env.example").read_text().splitlines() if l.startswith("CORS_ORIGINS="))
    clean_env.setenv("CORS_ORIGINS", line.split("=", 1)[1])
    assert Settings(_env_file=None).cors_origin_list == ["http://localhost:5173"]


def test_example_file_loads_once_its_two_placeholders_are_filled(clean_env, tmp_path):
    """The template is only usable after the hash and session secret are set."""
    text = (BACKEND / ".env.example").read_text()
    filled = text.replace("ADMIN_PASSWORD_HASH='replace-me-with-the-generated-hash'", f"ADMIN_PASSWORD_HASH='{HASH}'")
    filled = filled.replace("SESSION_SECRET=replace-with-a-long-random-string", f"SESSION_SECRET={SECRET}")
    assert filled != text
    settings = Settings(_env_file=write_env(tmp_path, filled))
    assert settings.cors_origin_list == ["http://localhost:5173"]
    assert settings.admin_password_hash == HASH


def test_empty_cors_gives_empty_list(clean_env, tmp_path):
    settings = Settings(_env_file=write_env(tmp_path, f"ADMIN_PASSWORD_HASH='{HASH}'\n"))
    assert settings.cors_origin_list == []


@pytest.mark.parametrize("bad", ["localhost:5173", "http://x.example/path", "javascript:alert(1)", "*"])
def test_invalid_cors_origins_fail_at_load_time(clean_env, tmp_path, bad):
    env = write_env(tmp_path, f"CORS_ORIGINS={bad}\n")
    with pytest.raises(ValidationError) as info:
        Settings(_env_file=env)
    assert "CORS_ORIGINS" in str(info.value).upper() or "cors_origins" in str(info.value)


def test_parse_cors_origins_helper_directly():
    assert parse_cors_origins("") == []
    assert parse_cors_origins(" http://a.test ,, https://b.test/ ") == ["http://a.test", "https://b.test"]


def test_environment_variables_override_the_env_file(clean_env, tmp_path):
    clean_env.setenv("CORS_ORIGINS", "https://from-env.example")
    env = write_env(tmp_path, f"ADMIN_PASSWORD_HASH='{HASH}'\nCORS_ORIGINS=https://from-file.example\n")
    assert Settings(_env_file=env).cors_origin_list == ["https://from-env.example"]


# ---------- bcrypt hash with '$' signs ----------

def test_bcrypt_hash_with_dollar_signs_reaches_the_app_unchanged(clean_env, tmp_path):
    env = write_env(tmp_path, f"ADMIN_PASSWORD_HASH='{HASH}'\n")
    settings = Settings(_env_file=env)
    assert settings.admin_password_hash == HASH
    assert settings.admin_password_hash.count("$") == 3


def test_hash_from_the_generator_script_round_trips(clean_env, tmp_path):
    line = hash_admin_password.make_line("generated-password-123")
    env = write_env(tmp_path, line + "\n")
    settings = Settings(_env_file=env)
    assert bcrypt.checkpw(b"generated-password-123", settings.admin_password_hash.encode())


def test_mangled_hash_is_rejected_with_a_clear_message(clean_env, tmp_path):
    mangled = HASH.replace("$", "", 1)  # what a shell or Compose substitution can do
    with pytest.raises(ValidationError) as info:
        Settings(_env_file=write_env(tmp_path, f"ADMIN_PASSWORD_HASH='{mangled}'\n"))
    assert "not a valid bcrypt hash" in str(info.value)


def test_placeholder_session_secret_is_rejected(clean_env, tmp_path):
    with pytest.raises(ValidationError):
        Settings(_env_file=write_env(tmp_path, "SESSION_SECRET=replace-with-a-long-random-string\n"))


def test_empty_hash_is_allowed_so_the_app_can_start_and_report_it(clean_env, tmp_path):
    settings = Settings(_env_file=write_env(tmp_path, "PLATFORM_NAME=AgencyFlow\n"))
    assert settings.admin_password_hash == ""


# ---------- helper scripts ----------

def test_check_config_reports_problems_without_printing_secrets(clean_env, capsys):
    clean_env.setenv("ADMIN_PASSWORD_HASH", HASH)
    clean_env.setenv("SESSION_SECRET", SECRET)
    clean_env.setenv("COOKIE_SECURE", "true")  # a production-style configuration
    code = check_config.main()
    out = capsys.readouterr().out
    assert code == 0
    assert HASH not in out and SECRET not in out
    assert "CORS origins" in out


def test_check_config_fails_on_bad_cors_and_names_the_setting(clean_env, capsys):
    clean_env.setenv("ADMIN_PASSWORD_HASH", HASH)
    clean_env.setenv("SESSION_SECRET", SECRET)
    clean_env.setenv("CORS_ORIGINS", "localhost:5173")
    assert check_config.main() == 1
    assert "CORS_ORIGINS" in capsys.readouterr().out


def test_hash_line_is_single_quoted_so_dollar_signs_are_safe():
    line = hash_admin_password.make_line("another-password-xyz")
    assert re.fullmatch(r"ADMIN_PASSWORD_HASH='\$2b\$12\$[./A-Za-z0-9]{53}'", line)


# ---------- Compose layout ----------

@pytest.mark.skipif(not (ROOT / "docker-compose.yml").exists(), reason="project root not available")
def test_compose_api_reads_secrets_from_a_mounted_file_not_env_file():
    doc = yaml.safe_load((ROOT / "docker-compose.yml").read_text())
    api = doc["services"]["api"]
    assert "env_file" not in api
    assert "./backend/.env:/app/.env:ro" in api["volumes"]
    rendered = yaml.safe_dump(doc)
    assert "ADMIN_PASSWORD_HASH" not in rendered and "SESSION_SECRET" not in rendered


@pytest.mark.skipif(not (ROOT / "docker-compose.yml").exists(), reason="project root not available")
def test_compose_substitutions_are_limited_to_postgres_settings():
    doc = yaml.safe_load((ROOT / "docker-compose.yml").read_text())
    for service in doc["services"].values():
        for value in (service.get("environment") or {}).values():
            names = re.findall(r"\$\{(\w+)", str(value))
            assert set(names) <= {"POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB"}, value
            assert "$" not in re.sub(r"\$\{[^}]*\}", "", str(value)), value


@pytest.mark.skipif(not (ROOT / ".env.example").exists(), reason="project root not available")
def test_root_env_file_has_no_dollar_signs():
    assert "$" not in (ROOT / ".env.example").read_text()


def test_dockerignore_keeps_secrets_out_of_the_image():
    lines = (BACKEND / ".dockerignore").read_text().splitlines()
    assert ".env" in lines and "!.env.example" in lines


def _compose_command():
    if shutil.which("docker-compose"):
        return ["docker-compose"]
    if shutil.which("docker") and subprocess.run(
        ["docker", "compose", "version"], capture_output=True
    ).returncode == 0:
        return ["docker", "compose"]
    return None


@pytest.mark.skipif(_compose_command() is None, reason="Docker Compose is not installed")
def test_compose_renders_without_warnings_for_a_hash_with_dollar_signs(tmp_path):
    """Runs the real Compose binary on a copy of the project layout."""
    shutil.copy(ROOT / "docker-compose.yml", tmp_path / "docker-compose.yml")
    shutil.copy(ROOT / ".env.example", tmp_path / ".env")
    (tmp_path / "backend").mkdir()
    (tmp_path / "backend" / "Dockerfile").write_text("FROM python:3.12-slim\n")
    # Deliberately UNQUOTED: this is the form that used to trigger the warnings.
    (tmp_path / "backend" / ".env").write_text(f"ADMIN_PASSWORD_HASH={HASH}\n")

    result = subprocess.run(_compose_command() + ["config"], cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    assert "variable is not set" not in result.stderr
    assert HASH not in result.stdout
