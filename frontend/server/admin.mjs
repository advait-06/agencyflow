import {identity,readSetting,setting} from "./templates.mjs"
import {makePdf} from "./pdf.mjs"
import {calculate} from "../src/admin/components/invoice.ts"
import {profile} from "./market.mjs"
import {config} from "./core.mjs"
import { archive, issue } from "./bills.mjs";
import {
  adminFields,
  clean,
  need,
  password,
  email,
  found,
  fail,
  search,
} from "./core.mjs";
import { adminOrders, customers, day } from "./orders.mjs";
import { manage } from "./catalog.mjs";
async function report({ name, db, q }) {
  const timezone = "Asia/Kolkata",
    today = day(new Date()),
    overview = name === "overview";
  const date_from = overview ? "1970-01-01" : q.date_from || today,
    date_to = overview ? today : q.date_to || today;
  const length = (Date.parse(date_to) - Date.parse(date_from)) / 86400000;
  need(overview || (length >= 0 && length <= 366));
  const range =
    "(o.created_at at time zone 'Asia/Kolkata')::date between $1::date and $2::date";
  const rows = (sql) => db.rows(sql, [date_from, date_to]);
  const active = range + " and status!='cancelled'";
  if (name === "reports/sales-by-day")
    return {
      date_from,
      date_to,
      days: await rows(
        `select d::date::text date,count(o.id)::int order_count,coalesce(sum(total_units),0)::int units,coalesce(sum(internal_value),0) value from generate_series($1::date,$2::date,'1 day') d left join orders o on (o.created_at at time zone 'Asia/Kolkata')::date=d::date and status!='cancelled' group by d order by d`,
      ),
    };
  if (name === "reports/customers")
    return {
      customers: await rows(
        `select c.id customer_id,c.shop_name,c.mobile_normalized mobile,count(*)::int order_count,sum(total_units)::int units,sum(internal_value) value,min(o.created_at) first_order_at,max(o.created_at) last_order_at,(extract(epoch from max(o.created_at)-min(o.created_at))/86400/nullif(count(*)-1,0))::float average_days_between_orders from orders o join customers c on c.id=o.customer_id where ${active} group by c.id order by order_count desc limit 100`,
      ),
    };
  if (name === "reports/agencies" || name === "reports/top-items") {
    const fields =
      name === "reports/agencies"
        ? "agency_id,agency_name_snapshot agency_name"
        : "agency_id,agency_name_snapshot agency_name,product_id,product_name_snapshot product_name,brand_snapshot brand_name" +
          (q.by === "variant"
            ? ",variant_id,variant_name_snapshot variant_name,sell_as_snapshot sell_as,pack_contents_snapshot pack_contents"
            : "");
    const items = await rows(
      `select ${fields},count(distinct o.id)::int order_count,sum(quantity)::int units,sum(line_amount) value from order_items i join orders o on o.id=i.order_id where ${active} group by ${fields.split(",").map((_, i) => i + 1)} order by units desc`,
    );
    if (name === "reports/top-items")
      return { items: items.slice(0, Number(q.limit) || 10) };
    const total = items.reduce((s, i) => s + Number(i.value), 0);
    return {
      total_value: total.toFixed(2),
      agencies: items.map((i) => ({
        ...i,
        share_percent: total ? (100 * i.value) / total : 0,
      })),
    };
  }
  const orders = await rows(
    "select status,customer_id,total_units,internal_value,created_at from orders o where " +
      range,
  );
  const stats = {
    pending: 0,
    confirmed: 0,
    dispatched: 0,
    completed: 0,
    cancelled: 0,
    timezone,
    date_from,
    date_to,
  };
  let cents = 0,
    units = 0;
  const counts = new Map();
  for (const o of orders) {
    stats[o.status]++;
    if (o.status === "cancelled") continue;
    cents += Math.round(o.internal_value * 100);
    units += o.total_units;
    counts.set(o.customer_id, (counts.get(o.customer_id) || 0) + 1);
  }
  const count = orders.length - stats.cancelled,
    value = (cents / 100).toFixed(2),
    repeat = [...counts.values()].filter((n) => n > 1).length;
  return {
    ...stats,
    active_orders: count,
    internal_order_value: value,
    active_sales_value: value,
    active_sales_note: "Excludes cancelled orders",
    total_orders: orders.length,
    orders_today: orders.filter((o) => day(o.created_at) === today).length,
    wholesale_units: units,
    average_order_value: (cents / 100 / (count || 1)).toFixed(2),
    ordering_customers: counts.size,
    repeat_customers: repeat,
    repeat_rate_percent: (100 * repeat) / (counts.size || 1),
  };
}
export async function admin(ctx) {
  const { db, name, user, method, b, q, res } = ctx;
  const [type, id, action] = name.split("/");
  if(ctx.seller&&name==="store-config"&&method==="GET")return {...await config(db),store_name:(await profile(db,ctx.seller)).shop}
 if(ctx.seller&&name==="shop-profile"){
 need(user.role==="super_admin",403)
 const current=await profile(db,ctx.seller)
 if(method==="GET")return current
 need(method==="PATCH",405)
 const data={}
 for(const k of Object.keys(current)){need(typeof b[k]==="string"&&b[k].length<=150);data[k]=b[k].trim()}
 data.shop=clean(data.shop,60)
 need(data.address.length>=2)
 await db.rows("insert into app_settings(key,value) values('shop_profile',$1) on conflict(key) do update set value=excluded.value",[JSON.stringify(data)])
 return data
 }
  if(name==="invoice-profile"&&ctx.seller){
    need(user.role==="super_admin",403)
    if(method==="GET")return await readSetting(db,"invoice_identity")||await profile(db,ctx.seller)
    need(method==="PATCH",405)
    return setting(db,"invoice_identity",b.reset===true?null:identity(b))
  }
  if (type === "bills") return archive(ctx);
  if (type === "invoice" && id && (!action || action === "issue" || action==="preview")) {
    const order = found(
      await db.one(
        "select id,order_number,shop_name_snapshot,status,exists(select from order_items where order_id=$1 and product_name_snapshot ilike '%· Demo%') demo from orders where id=$1",
        [id],
      ),
    );
    const key = "invoice:" + order.id;
    const defaults=await readSetting(db,"invoice_identity")||(ctx.seller?await profile(db,ctx.seller):JSON.parse(process.env.INVOICE_SHOP || "null"))
    const shop=b.identity?identity(b.identity):defaults
    const layout=ctx.seller?.slug==="amrut"?null:await readSetting(db,"invoice_layout")
    if (method === "GET" && !action) {
      const issued = await db.one(
        "select value from app_settings where key=$1",
        ["issued:" + order.id],
      );
      if (issued) {
        const snap = found(
          await db.one("select value from app_settings where key=$1", [
            "snapshot:" + issued.value,
          ]),
        );
        return { ...JSON.parse(snap.value), issued: issued.value };
      }
      need(shop?.shop, 503, "Invoice details are not configured");
      const saved = await db.one(
        "select value from app_settings where key=$1",
        [key],
      );
      return { shop,custom:!!layout, draft: saved ? JSON.parse(saved.value) : null };
    }
    need(action ? method === "POST" : method === "PATCH", 405);
    const text = (s, n) => typeof s === "string" && s.length <= n;
    need(text(b.number, 16) && /^[a-z0-9/-]{1,16}$/i.test(b.number));
    for (const field of [
      "buyer",
      "address",
      "gstin",
      "mobile",
      "date",
      "memo",
      "note",
      "hamali",
    ])
      need(text(b[field], 240));
    need(["split", "igst", "none"].includes(b.tax));
    const items = await db.rows(
      "select id from order_items where order_id=$1",
      [id],
    );
    need(Array.isArray(b.lines) && b.lines.length === items.length);
    for (const item of items) {
      const line = b.lines.find((l) => l?.id === item.id);
      need(
        line &&
          [
            "label",
            "pack",
            "hsn",
            "rate",
            "qty",
            "gst",
            "free",
            "discount",
            "mrp",
          ].every((k) => text(line[k], 180)),
      );
    }
    if (action) {
      need(shop?.shop, 503, "Invoice profile unavailable");
      if(action==="preview"){
        const d={...b,number:"DRAFT"},t=calculate(d)
        need(t.valid)
        return {pdf:makePdf(shop,d,t,true,layout)}
      }
      return issue(ctx, order, shop,layout);
    }
    need(
      !(await db.one("select 1 from app_settings where key=$1", [
        "issued:" + order.id,
      ])),
      409,
      "A bill already exists for this order.",
    );
    await db.rows("select pg_advisory_xact_lock(hashtext($1))", [
      "bill:" + b.number.toUpperCase(),
    ]);
    const duplicate = await db.one(
      "select 1 from app_settings where key like 'invoice:%' and key<>$1 and upper(value::jsonb->>'number')=upper($2)",
      [key, b.number],
    );
    need(
      !duplicate,
      409,
      "That invoice number is already saved for another order.",
    );
    await db.rows(
      "insert into app_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",
      [key, JSON.stringify(b)],
    );
    return { saved: true };
  }
  if (type === "orders") return adminOrders(ctx);
  if (type === "customers") return customers(ctx);
  if (["overview", "reports"].includes(type) && method === "GET")
    return report(ctx);
  if (type === "notifications") {
    if (method === "GET")
      return {
        items: await db.rows(
          "select * from admin_notifications order by created_at desc limit 20",
        ),
        unread_count: (
          await db.one(
            "select count(*)::int n from admin_notifications where read_at is null",
          )
        ).n,
      };
    need(method === "POST");
    if (id === "read-all")
      return {
        marked: (
          await db.rows(
            "update admin_notifications set read_at=now() where read_at is null returning id",
          )
        ).length,
      };
    return found(
      await db.one(
        "update admin_notifications set read_at=now() where id=$1 returning *",
        [id],
      ),
    );
  }
  if (name === "images/check" && method === "POST")
    return {
      url: b.url,
      valid: false,
      reason:
        "Remote checks disabled. Use an HTTPS image link and verify the preview.",
    };
  if (!["settings", "database", "users"].includes(type)) return manage(ctx);
  need(user.role === "super_admin", 403, "Super admin required");
  if (name === "settings/order-total" && method === "PATCH") {
    need(typeof b.show_order_total === "boolean");
    await db.rows(
      "insert into app_settings(key,value) values('show_order_total',$1) on conflict(key) do update set value=excluded.value",
      [String(b.show_order_total)],
    );
    return { show_order_total: b.show_order_total };
  }
  if (name === "database/status" && method === "GET") {
    const tables = [
      "agencies",
      "brands",
      "categories",
      "products",
      "product_variants",
      "customers",
      "orders",
      "order_items",
      "admin_users",
      "customer_accounts",
      "auth_sessions",
    ];
    return {
      ...(await db.one(
        "select current_database() as database,current_setting('server_version') server_version,version_num migration_revision,now() checked_at from alembic_version",
      )),
      tables: await db.rows(
        tables
          .map((t) => "select '" + t + "' name,count(*)::int rows from " + t)
          .join(" union all "),
      ),
    };
  }
  if (name === "database/purge-expired-sessions" && method === "POST")
    return {
      removed: (
        await db.rows(
          "delete from auth_sessions where expires_at<now() returning id",
        )
      ).length,
    };
  need(type === "users", 404);
  if (method === "GET")
    return (
      await db.rows(
        "select " + adminFields + " from admin_users order by display_name",
      )
    ).filter((a) => search(a.email + " " + a.display_name, q.q));
  need(id !== user.id, 403, "Use Settings for your own account");
  if (id && action === "revoke-sessions" && method === "POST")
    return {
      revoked: (
        await db.rows(
          "delete from auth_sessions where subject_id=$1 returning id",
          [id],
        )
      ).length,
    };
  need(
    (!id && method === "POST") ||
      (id && method === "PATCH") ||
      (id && action === "set-password" && method === "POST"),
  );
  const data = {};
  if (!id || action === "set-password")
    data.password_hash = await password(
      b.password,
      id ? b.confirm_password : b.password,
    );
  if (!id || b.email) data.email = email(b.email);
  if (!id || b.display_name) data.display_name = clean(b.display_name);
  if (!id || b.role) data.role = b.role || "admin";
  if (typeof b.is_active === "boolean") data.is_active = b.is_active;
  if (!id) res.status(201);
  const saved = await db.write("admin_users", data, id);
  if (id) await db.rows("delete from auth_sessions where subject_id=$1", [id]);
  return db.one("select " + adminFields + " from admin_users where id=$1", [
    saved.id,
  ]);
}
