"""Create a fresh, local owner workspace from committed source without copying runtime data."""
import argparse
import json
from pathlib import Path
import re
import secrets
import subprocess

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("slug", help="Unique lowercase identifier, e.g. west-traders")
parser.add_argument("name", help="Customer-facing store name")
parser.add_argument("--port", type=int, required=True, help="Unused local API port above 1024")
args = parser.parse_args()
if not re.fullmatch(r"[a-z][a-z0-9-]{2,29}", args.slug) or not 1024 < args.port < 65536:
    parser.error("Use a 3–30 character slug and a valid port above 1024")
if not re.fullmatch(r"[\w .&'-]{2,80}", args.name.strip()):
    parser.error("Use a short store name without control characters or special syntax")
dest = root / "stores" / args.slug
dest.mkdir(parents=True, exist_ok=False, mode=0o700)
subprocess.run(["git", "checkout-index", "--all", "--prefix=" + str(dest) + "/"], cwd=root, check=True)
db = args.slug.replace("-", "_")
(dest / ".env").write_text(f"COMPOSE_PROJECT_NAME=af-{args.slug}\nPOSTGRES_DB={db}\nPOSTGRES_USER={db}\nPOSTGRES_PASSWORD={secrets.token_hex(32)}\n")
api = dest / "backend/.env"
api.write_text((dest / "backend/.env.example").read_text().replace("STORE_NAME=Amrut Traders", "STORE_NAME='" + args.name.strip().replace("'", "\\'") + "'").replace("replace-with-a-long-random-string", secrets.token_urlsafe(48)))
for path in (dest / ".env", api):
    path.chmod(0o600)
compose = dest / "docker-compose.yml"
compose.write_text(compose.read_text().replace('"8000:8000"', f'"127.0.0.1:{args.port}:8000"'))
(dest / "frontend/.env.local").write_text(f"VITE_API_PROXY_TARGET=http://127.0.0.1:{args.port}\n")
app = dest / "frontend/amplify.jsonc"
config = json.loads(app.read_text())
config["name"] = "af-" + args.slug
app.write_text(json.dumps(config, indent=2) + "\n")
print(f"Prepared {dest}. Set an independent admin password hash before startup. See docs/RELEASE.md.")
