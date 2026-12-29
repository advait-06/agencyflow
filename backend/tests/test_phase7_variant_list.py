from tests.conftest import admin_headers
from tests.test_phase7_catalogue import agency, category, product, variant


def test_all_variants_list_filters_by_product_status_and_search(client):
    h = admin_headers(client)
    a = agency(client, h)
    c = category(client, h)
    p1 = product(client, h, a["id"], c["id"], name="Sunflower Oil")
    p2 = product(client, h, a["id"], c["id"], name="Mustard Oil")
    v1 = variant(client, h, p1["id"], name="1 L pouch")
    variant(client, h, p2["id"], name="5 L jar", pack_contents="4 × 5 L jars")
    client.patch(f"/api/admin/variants/{v1['id']}", headers=h, json={"is_active": False})

    everything = client.get("/api/admin/variants", headers=h).json()
    assert everything["total"] == 2
    assert {row["product_name"] for row in everything["items"]} == {"Sunflower Oil", "Mustard Oil"}
    assert client.get("/api/admin/variants?product_id=" + p2["id"], headers=h).json()["total"] == 1
    assert client.get("/api/admin/variants?is_active=false", headers=h).json()["items"][0]["name"] == "1 L pouch"
    assert client.get("/api/admin/variants?q=4 %C3%97 5", headers=h).json()["total"] == 1
