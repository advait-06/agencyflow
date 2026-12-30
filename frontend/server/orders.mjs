import {
  need,
  found,
  config,
  page,
  search,
  token,
  clean,
  mobile,
} from "./core.mjs";
import { visible, joins } from "./catalog.mjs";
const next = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["dispatched", "cancelled"],
  dispatched: ["completed"],
  completed: [],
  cancelled: [],
};
const fields =
  "agency_name_snapshot agency_name,product_name_snapshot product_name,brand_snapshot brand_name,variant_name_snapshot variant_name,sell_as_snapshot sell_as,pack_contents_snapshot pack_contents,quantity";
export const summary =
  "id,customer_id,order_number,shop_name_snapshot shop_name,mobile_snapshot mobile,status,item_count,total_units,internal_value,created_at";
async function confirm(db, row) {
  const {
    id,
    order_number,
    shop_name_snapshot: shop_name,
    status,
    created_at,
    item_count,
    total_units,
    internal_value,
  } = found(row);
  return {
    order_number,
    shop_name,
    status,
    created_at,
    item_count,
    total_units,
    ...((await config(db)).show_order_total
      ? { order_total: internal_value }
      : {}),
    items: await db.rows(
      "select " +
        fields +
        " from order_items where order_id=$1 order by agency_name,product_name",
      [id],
    ),
  };
}
export async function customerOrders({ db, auth, name, q, method,marketplace=false }) {
 const accountField=marketplace?"market_account":"account_id"
  need(method === "GET", 405);
  const [, id] = name.split("/");
  if (id)
    return confirm(
      db,
      await db.one("select * from orders where id=$1 and "+accountField+"=$2", [
        id,
        auth.subject_id,
      ]),
    );
  return (marketplace?(rows)=>rows:page)(
    await db.rows(
      "select id,order_number,status,created_at,item_count,total_units from orders where "+accountField+"=$1 order by created_at desc",
      [auth.subject_id],
    ),
    q,
  );
}
export async function order({ db, method, name, q, b, user, auth, res, marketplace=false }) {
  if (method === "GET" && name === "lookup")
    return confirm(
      db,
      await db.one(
        "select * from orders where order_number=$1 and mobile_snapshot=$2",
        [clean(q.order_number, 20).toUpperCase(), mobile(q.mobile)],
      ),
    );
  need(method === "POST" && !name, 405);
  const phone = mobile(b.mobile),
    shop = clean(b.shop_name),
    key = clean(b.client_request_id, 64),
    account = auth?.subject_id || null;
  need(!user || user.mobile === phone, 403);
  need(
    Array.isArray(b.items) &&
      b.items.length > 0 &&
      b.items.length <= 100 &&
      Object.keys(b).every((k) =>
        ["mobile", "shop_name", "items", "client_request_id"].includes(k),
      ),
  );
  const lines = new Map();
  for (const item of b.items) {
    need(
      item &&
        Object.keys(item).every((k) =>
          ["variant_id", "quantity", "scheme"].includes(k),
        ) &&
        typeof item.variant_id === "string" &&
        /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(item.variant_id) &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0,
    );
    const n = (lines.get(item.variant_id) || 0) + item.quantity;
    need(n <= 999);
    lines.set(item.variant_id, n);
  }
  await db.rows("select pg_advisory_xact_lock(hashtext($1))", [key]);
  const existing = await db.one(
    "select * from orders where client_request_id=$1",
    [key],
  );
  res.status(201);
  if (existing) {
    need(
      existing.mobile_snapshot === phone && existing[marketplace?"market_account":"account_id"] === account,
      409,
    );
    return confirm(db, existing);
  }
  const ids = new Set(lines.keys());
  for (const { offer } of await db.rows(
    "select offer from product_variants where id=any($1::uuid[])",
    [[...ids]],
  ))
    if (offer?.gift) ids.add(offer.gift);
  const packs = await db.rows(
    `select p.gst_rate,v.stock,v.offer,p.id product_id,a.id agency_id,v.id variant_id,a.name agency_name_snapshot,p.name product_name_snapshot,b.name brand_snapshot,v.name variant_name_snapshot,v.sell_as sell_as_snapshot,v.pack_contents pack_contents_snapshot,v.unit_price unit_price_snapshot from ${joins} join product_variants v on v.product_id=p.id where ${visible} and p.is_available and v.is_active and v.is_available and v.id=any($1::uuid[]) order by v.id for update of v for share of p,a,c`,
    [[...ids]],
  );
  const items = [],
    gifts = new Map();
  for (const [id, quantity] of lines) {
    const pack = packs.find((p) => p.variant_id === id);
    need(pack, 422, "Some products are no longer available");
    const { stock, offer, ...item } = pack;
    const expected = b.items.find((i) => i.variant_id === id).scheme;
    if (expected !== undefined) {
      const gift = packs.find((p) => p.variant_id === offer?.gift);
      need(
        offer &&
          quantity >= offer.buy &&
          expected ===
            [offer.buy, offer.percent, offer.gift, offer.free].join("/") &&
          (!offer.gift ||
            gift?.stock >= offer.free + (id === offer.gift ? offer.buy : 0)),
        422,
        "Offer changed or sold out. Remove this size from the cart and add it again.",
      );
    }
    if (offer && quantity >= offer.buy) {
      if (offer.percent) {
        const cents = BigInt(item.unit_price_snapshot.replace(".", ""));
        const net = (cents * BigInt(100 - offer.percent) + 50n) / 100n;
        item.unit_price_snapshot =
          String(net / 100n) + "." + String(net % 100n).padStart(2, "0");
      } else {
        const gift = packs.find((p) => p.variant_id === offer.gift);
        if (
          gift &&
          gift.stock >= offer.free + (id === offer.gift ? offer.buy : 0)
        )
          gifts.set(
            offer.gift,
            (gifts.get(offer.gift) || 0) +
              Math.floor(quantity / offer.buy) * offer.free,
          );
      }
    }
    items.push({ ...item, quantity });
  }
  for (const { stock, offer, ...pack } of packs) {
    const free = gifts.get(pack.variant_id) || 0;
    const used = (lines.get(pack.variant_id) || 0) + free;
    need(
      used <= stock && free <= 99999,
      422,
      pack.product_name_snapshot +
        " · " +
        pack.variant_name_snapshot +
        ": " +
        stock +
        " available. Reduce quantity including any free units.",
    );
    if (free)
      items.push({
        ...pack,
        quantity: free,
        unit_price_snapshot: "0.00",
        variant_name_snapshot:
          "Free · " + pack.variant_name_snapshot.slice(0, 110),
      });
    if (used)
      await db.rows("update product_variants set stock=stock-$1 where id=$2", [
        used,
        pack.variant_id,
      ]);
  }
  const customer = await db.one(
    `insert into customers(id,mobile_normalized,shop_name,first_order_at,last_order_at) values(gen_random_uuid(),$1,$2,now(),now()) on conflict(mobile_normalized) do update set first_order_at=coalesce(customers.first_order_at,now()),last_order_at=now() returning id`,
    [phone, shop],
  );
  const created = await db.write("orders", {
    order_number: "ORD-" + token().slice(0, 16).toUpperCase(),
    customer_id: customer.id,
    [marketplace?"market_account":"account_id"]: account,
    shop_name_snapshot: shop,
    mobile_snapshot: phone,
    item_count: items.length,
    total_units: items.reduce((a, b) => a + b.quantity, 0),
    internal_value: 0,
    client_request_id: key,
  });
  for (const i of items) {
    const quantity = i.quantity;
    need(quantity);
    const cents =
      BigInt(i.unit_price_snapshot.replace(".", "")) * BigInt(quantity);
    await db.write("order_items", {
      ...i,
      order_id: created.id,
      reserved: true,
      quantity,
      line_amount:
        String(cents / 100n) + "." + String(cents % 100n).padStart(2, "0"),
    });
  }
  const saved = await db.one(
    "update orders set internal_value=(select sum(line_amount) from order_items where order_id=$1) where id=$1 returning *",
    [created.id],
  );
  await db.rows(
    "insert into order_status_events(order_id,to_status,changed_by,note) values($1,'pending','customer','Order placed')",
    [created.id],
  );
  await db.write("admin_notifications", {
    kind: "new_order",
    title: "New order " + saved.order_number,
    body: shop,
    order_id: saved.id,
  });
  return confirm(db, saved);
}
export async function adminOrders({ db, method, q, name, b, user }) {
  const [, id, action] = name.split("/");
  if (!id && method === "GET") {
    const list = await db.rows(
      "select " +
        summary +
        " from orders where ($1::uuid is null or exists(select from order_items where order_id=orders.id and agency_id=$1)) order by created_at desc",
      [q.agency_id || null],
    );
    return page(
      list.filter(
        (x) =>
          search([x.order_number, x.mobile, x.shop_name].join(" "), q.q) &&
          (!q.status || q.status === x.status) &&
          (!q.date_from || day(x.created_at) >= q.date_from) &&
          (!q.date_to || day(x.created_at) <= q.date_to),
      ),
      q,
    );
  }
  if (method === "PATCH" && action === "status") {
    const old = found(
      await db.one("select status from orders where id=$1 for update", [id]),
    );
    need(
      next[old.status].includes(b.status),
      422,
      "Order cannot move from " + old.status + " to " + b.status,
    );
    if (b.status === "cancelled") {
      for (const row of await db.rows(
        "select variant_id,sum(quantity) units from order_items where order_id=$1 and reserved group by variant_id order by variant_id",
        [id],
      ))
        await db.rows(
          "update product_variants set stock=stock+$1 where id=$2",
          [row.units, row.variant_id],
        );
    }
    await db.write("orders", { status: b.status }, id);
    await db.rows(
      "insert into order_status_events(order_id,from_status,to_status,changed_by,note) values($1,$2,$3,$4,$5)",
      [id, old.status, b.status, user.email, b.note || null],
    );
  } else need(method === "GET", 405);
  const row = found(
    await db.one("select " + summary + " from orders where id=$1", [id]),
  );
  return {
    ...row,
    items: await db.rows(
      "select id,agency_id,product_id,variant_id,gst_rate,unit_price_snapshot unit_price,line_amount," +
        fields +
        " from order_items where order_id=$1",
      [id],
    ),
    events: await db.rows(
      "select * from order_status_events where order_id=$1 order by id",
      [id],
    ),
    next_statuses: next[row.status],
  };
}
export const day = (d) => new Date(+d + 19800000).toISOString().slice(0, 10);
export async function customers({ db, method, name, q, b }) {
  const [, id, action] = name.split("/");
  if (method === "PATCH" && action === "account") {
    need(typeof b.is_active === "boolean");
    const a = found(
      await db.one(
        "update customer_accounts set is_active=$1 where customer_id=$2 returning id",
        [b.is_active, id],
      ),
    );
    if (!b.is_active)
      await db.rows("delete from auth_sessions where subject_id=$1", [a.id]);
    return { customer_id: id, has_account: true, is_active: b.is_active };
  }
  need(method === "GET", 405);
  const list = await db.rows(
    `select c.id,c.shop_name,c.mobile_normalized mobile,c.first_order_at,c.last_order_at,count(o.id) filter(where status!='cancelled')::int active_order_count,count(o.id) filter(where status='cancelled')::int cancelled_count,coalesce(sum(total_units) filter(where status!='cancelled'),0)::int active_units,coalesce(sum(internal_value) filter(where status!='cancelled'),0) active_value from customers c left join orders o on o.customer_id=c.id where ($1::uuid is null or c.id=$1) group by c.id order by c.last_order_at desc nulls last`,
    [id || null],
  );
  if (!id)
    return page(
      list.filter((c) => search(c.shop_name + " " + c.mobile, q.q)),
      q,
    );
  return {
    ...found(list[0]),
    account: (await db.one(
      "select true has_account,owner_name,email,is_active,last_login_at from customer_accounts where customer_id=$1",
      [id],
    )) || { has_account: false },
    orders: await db.rows(
      "select " +
        summary +
        " from orders where customer_id=$1 order by created_at desc",
      [id],
    ),
    purchases: await db.rows(
      `select agency_id,agency_name_snapshot agency_name,product_id,product_name_snapshot product_name,brand_snapshot brand_name,variant_id,variant_name_snapshot variant_name,sell_as_snapshot sell_as,pack_contents_snapshot pack_contents,sum(quantity)::int total_quantity,count(distinct o.id)::int order_count,max(o.created_at) last_ordered_at from order_items i join orders o on o.id=i.order_id where customer_id=$1 and status!='cancelled' group by 1,2,3,4,5,6,7,8,9`,
      [id],
    ),
  };
}
