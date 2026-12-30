import { session } from "./auth.mjs";
import { clean, need, found, password, email, mobile } from "./core.mjs";

export async function review(ctx, slots, transact, existing) {
  const { db, b, name, method, res } = ctx;
  if (name === "register" && method === "POST") {
    const shop = clean(b.shop, 60),
      contact = clean(b.contact, 80),
      address = clean(b.address, 150),
      goods = clean(b.goods, 200);
    need(
      !existing.some((s) => s.name.toLowerCase() === shop.toLowerCase()),
      409,
      "Business name already in use",
    );
    const args = [
      shop,
      contact,
      mobile(b.phone),
      email(b.email),
      address,
      goods,
      await password(b.password, b.confirm_password),
    ];
    const row = await db.one(
      "insert into seller_applications(shop,contact,phone,email,address,goods,password_hash) values($1,$2,$3,$4,$5,$6,$7) returning id,status",
      args,
    );
    res.status(201);
    return row;
  }
  if (name === "status" && method === "POST")
    return found(
      await db.one(
        "select id,status,reason,shop from seller_applications where id=$1 and email=$2",
        [clean(b.id, 36), email(b.email)],
      ),
    );
  const auth = await session(ctx, "admin");
  need((auth?.user || ctx.user)?.role === "super_admin", 403);
  if (auth) return auth;
  if (name === "applications" && method === "GET") {
    const items = await db.rows(
      "select id,shop,address,phone,email,contact,goods,status,reason,submitted,reviewed from seller_applications order by submitted desc",
    );
    return {
      items,
      available:
        slots.size - items.filter((x) => x.status === "approved").length,
    };
  }
  const [type, id] = name.split("/");
  need(
    method === "PATCH" &&
      type === "applications" &&
      id &&
      ["approved", "rejected"].includes(b.status),
    405,
  );
  await db.rows("select pg_advisory_xact_lock(7429152)");
  const row = found(
    await db.one("select * from seller_applications where id=$1 for update", [
      id,
    ]),
  );
  need(row.status === "pending", 409, "Already reviewed. Refresh the list.");
  let slot = null;
  if (b.status === "approved") {
    const used = new Set(
      (
        await db.rows(
          "select slot from seller_applications where slot is not null",
        )
      ).map((r) => r.slot),
    );
    for (const [key, s] of slots) {
      if (used.has(key)) continue;
      // A previous attempt may have committed the isolated database just before a restart.
      const ready = await transact(s.connection, async (local) => {
        const marker = await local.one(
          "select value from app_settings where key='application_id'",
        );
        if (marker) return marker.value === id;
        if (await local.one("select id from admin_users limit 1")) return false;
        await local.write("admin_users", {
          email: row.email,
          display_name: row.contact,
          role: "super_admin",
          password_hash: row.password_hash,
        });
        const profile = {
          shop: row.shop,
          address: row.address,
          phone: row.phone,
          email: row.email,
          gstin: "",
          licence: "",
          jurisdiction: "Mehkar",
          bank: "",
          account: "",
          ifsc: "",
        };
        await local.rows(
          "insert into app_settings(key,value) values('application_id',$1),('shop_profile',$2)",
          [id, JSON.stringify(profile)],
        );
        return true;
      });
      if (ready) {
        slot = key;
        break;
      }
    }
    need(
      slot,
      409,
      "No unused seller database is available. This application remains pending.",
    );
  }
  return db.one(
    "update seller_applications set status=$2,reason=$3,reviewer=$4,reviewed=now(),slot=$5,password_hash=null where id=$1 returning status",
    [id, b.status, slot ? null : clean(b.reason, 240), ctx.user.id, slot],
  );
}
