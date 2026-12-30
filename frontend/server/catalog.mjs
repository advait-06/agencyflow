import { need, found, config, search, page, token, clean } from "./core.mjs";
export const visible = `p.is_active and a.is_active and c.is_active and coalesce(s.is_active,true) and coalesce(b.is_active,true)`;
export const joins =
  " products p join agencies a on a.id=p.agency_id join categories c on c.id=p.category_id left join categories s on s.id=p.subcategory_id left join brands b on b.id=p.brand_id ";
export async function catalog({ db, q, name, method,unpaged=false }) {
  need(method === "GET", 405);
  if (name === "config") return config(db);
  const [type, id] = name.split("/");
  const products =
    await db.rows(`select p.id,p.name,p.image_url,p.description,p.created_at,p.is_featured,p.is_available,
 json_build_object('id',a.id,'name',a.name,'slug',a.slug,'logo_url',a.logo_url) agency,
 json_build_object('id',c.id,'name',c.name,'slug',c.slug) category,
 case when b.id is not null then json_build_object('name',b.name,'id',b.id) end brand,
 case when s.id is not null then json_build_object('id',s.id,'name',s.name,'slug',s.slug) end subcategory,
 (select json_agg(json_build_object('id',v.id,'name',v.name,'sell_as',v.sell_as,'pack_contents',v.pack_contents,'unit_price',v.unit_price::text,'image_url',v.image_url,'stock',v.stock,'offer',v.offer,'is_available',v.is_available and v.stock>0) order by v.sort_order,v.name) from product_variants v where v.is_active and v.product_id=p.id) variants
 from ${joins} where ${visible} and exists(select from product_variants v where v.product_id=p.id and v.is_active) order by p.created_at desc`);
  for (const p of products)
    p.is_available = p.is_available && p.variants.some((v) => v.is_available);
  const packs = new Map(
    products.flatMap((p) => p.variants.map((v) => [v.id, { p, v }])),
  );
  for (const { p, v } of packs.values()) {
    const o = v.offer;
    if (!o) continue;
    const gift = packs.get(o.gift);
    if (
      !p.is_available ||
      !v.is_available ||
      v.stock < o.buy ||
      (o.gift &&
        (!gift?.p.is_available ||
          !gift.v.is_available ||
          gift.v.stock < o.free + (o.gift === v.id ? o.buy : 0)))
    )
      v.offer = null;
    else if (gift) o.label = gift.p.name + " · " + gift.v.name;
  }
  if (type === "products") {
    if (id) return found(products.find((p) => p.id === id));
    const list = products.filter(
      (p) =>
        search(
          [p.name, p.brand?.name, p.agency.name, p.category.name].join(" "),
          q.q,
        ) &&
        (!q.agency_slug || p.agency.slug === q.agency_slug) &&
        (!q.category_slug || p.category.slug === q.category_slug) &&
        (!q.subcategory_slug || p.subcategory?.slug === q.subcategory_slug) &&
        (!q.brand_id || p.brand?.id === q.brand_id) &&
        (!q.featured || p.is_featured === (q.featured === "true")) &&
        (q.in_stock !== "true" ||
          (p.is_available && p.variants.some((v) => v.is_available))),
    );
    if(unpaged)return list;
    return page(
      q.sort === "name"
        ? list.sort((a, b) => a.name.localeCompare(b.name))
        : list,
      q,
    );
  }
  const scope = products.filter(
    (p) => !(id || q.agency_slug) || p.agency.slug === (id || q.agency_slug),
  );
  const count = (f) => scope.filter(f).length;
  const brands = async () =>
    (
      await db.rows(
        "select b.id,b.name,b.logo_url,b.agency_id,a.slug agency_slug,a.name agency_name from brands b join agencies a on a.id=b.agency_id where b.is_active and a.is_active order by b.name",
      )
    )
      .map((b) => ({ ...b, product_count: count((p) => p.brand?.id === b.id) }))
      .filter((b) => b.product_count);
  if (type === "brands") return brands();
  const categories = async () => {
    const cats = await db.rows(
      "select id,name,slug,parent_id from categories where is_active order by sort_order,name",
    );
    return cats
      .filter((c) => !c.parent_id)
      .map((c) => ({
        ...c,
        product_count: count((p) => p.category.id === c.id),
        subcategories: cats
          .filter((s) => s.parent_id === c.id)
          .map((s) => ({
            ...s,
            product_count: count((p) => p.subcategory?.id === s.id),
          }))
          .filter((s) => s.product_count),
      }))
      .filter((c) => c.product_count);
  };
  if (type === "categories") return categories();
  need(type === "agencies", 404);
  const list = (
    await db.rows(
      "select id,name,description,logo_url,slug from agencies where is_active order by name",
    )
  ).map((a) => ({ ...a, product_count: count((p) => p.agency.id === a.id) }));
  return id
    ? {
        ...found(list.find((a) => a.slug === id)),
        brands: await brands(),
        categories: await categories(),
      }
    : list;
}
const fields = {
  agencies: "name description logo_url is_active",
  categories: "name description parent_id is_active sort_order",
  brands: "name agency_id description logo_url is_active",
  products:
    "name agency_id category_id brand_id subcategory_id description image_url gst_rate is_active is_available is_featured",
  variants:
    "name sell_as pack_contents unit_price stock offer image_url is_active is_available sort_order",
};
export async function manage({ name, method, b, db, q, res, user }) {
  let [kind, id, action] = name.split("/");
  const product = kind === "products" && action === "variants" ? id : null;
  if (product) {
    kind = "variants";
    id = null;
    need(method === "POST");
  }
  need(Object.hasOwn(fields, kind), 404);
  const table = kind === "variants" ? "product_variants" : kind;
  if (method === "GET") {
    if (kind === "variants" && action === "price-history")
      return db.rows(
        "select * from price_audit_logs where variant_id=$1 order by changed_at desc",
        [id],
      );
    if (kind === "products" && id)
      return {
        ...found(await db.one("select * from products where id=$1", [id])),
        variants: await db.rows(
          "select * from product_variants where product_id=$1 order by sort_order,name",
          [id],
        ),
      };
    let list = await db.rows(
      kind === "products"
        ? `select p.*,a.name agency_name,c.name category_name,b.name brand_name,s.name subcategory_name,(select count(*)::int from product_variants where product_id=p.id) variant_count,(select coalesce(sum(stock),0)::int from product_variants where product_id=p.id and is_active and is_available) units_available from ${joins} order by p.created_at desc`
        : kind === "variants"
          ? "select v.*,p.name product_name,p.agency_id,a.name agency_name from product_variants v join products p on p.id=v.product_id join agencies a on a.id=p.agency_id order by v.created_at desc"
          : "select * from " + table + " order by name",
    );
    list = list.filter(
      (x) =>
        search(x.name + " " + (x.product_name || ""), q.q) &&
        [
          "agency_id",
          "category_id",
          "product_id",
          "is_active",
          "is_available",
        ].every((k) => !q[k] || String(x[k]) === q[k]),
    );
    return ["variants", "products"].includes(kind) ? page(list, q) : list;
  }
  if (method === "DELETE" && id) {
    found(
      await db.one("delete from " + table + " where id=$1 returning id", [id]),
    );
    res.status(204);
    return null;
  }
  if (action === "deactivate" && method === "POST")
    return db.write(table, { is_active: false }, id);
  need((method === "PATCH" && id) || (method === "POST" && !id));
  const old = id
    ? found(
        await db.one("select * from " + table + " where id=$1 for update", [
          id,
        ]),
      )
    : {};
  const data = Object.fromEntries(
    fields[kind]
      .split(" ")
      .filter((k) => Object.hasOwn(b, k))
      .map((k) => [k, b[k]]),
  );
  if (!id || data.name !== undefined) data.name = clean(b.name, 180);
  if (data.gst_rate !== undefined)
    need(
      /^\d{1,3}(\.\d{1,2})?$/.test(data.gst_rate) &&
        Number(data.gst_rate) <= 100,
    );
  if (data.stock !== undefined) {
    need(
      Number.isInteger(data.stock) &&
        data.stock >= 0 &&
        data.stock <= 2147483647,
    );
    if (id)
      need(
        b.previous_stock === old.stock,
        409,
        "Stock changed. Reload the product before editing stock.",
      );
  }
  if (data.offer != null) {
    const { buy, percent, gift, free } = data.offer;
    const count = (n) => Number.isInteger(n) && n > 0 && n <= 999;
    need(count(buy));
    if (percent != null) {
      need(count(percent) && percent < 100);
      data.offer = { buy, percent };
    } else {
      need(
        count(free) &&
          free <= 99 &&
          (await db.one("select id from product_variants where id=$1", [gift])),
      );
      data.offer = { buy, gift, free };
    }
  }
  if (data.image_url?.startsWith?.("data:image/jpeg;base64,")) {
    const encoded = data.image_url.slice(23),
      bytes = Buffer.from(encoded, "base64");
    need(
      bytes.length <= 145000 &&
        bytes.subarray(0, 3).toString("hex") === "ffd8ff" &&
        bytes.subarray(-2).toString("hex") === "ffd9",
    );
    const key = token();
    await db.rows("insert into app_settings(key,value) values($1,$2)", [
      "photo:" + key,
      bytes.toString("base64"),
    ]);
    data.image_url = "/api/images/" + key;
  }
  for (const k of ["image_url", "logo_url"])
    if (data[k] && !/^\/api\/images\/[a-f0-9]{64}$/.test(data[k]))
      need(/^https:\/\//i.test(data[k]));
  if (!id) {
    res.status(201);
    if (["agencies", "brands", "categories"].includes(kind))
      data.slug =
        data.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 48) +
        "-" +
        token().slice(0, 8);
    if (product) data.product_id = product;
  }
  if (kind === "products") {
    const p = { ...old, ...data };
    need(
      await db.one(
        "select id from categories where id=$1 and parent_id is null",
        [p.category_id],
      ),
    );
    if (p.brand_id)
      need(
        await db.one("select id from brands where id=$1 and agency_id=$2", [
          p.brand_id,
          p.agency_id,
        ]),
      );
    if (p.subcategory_id)
      need(
        await db.one("select id from categories where id=$1 and parent_id=$2", [
          p.subcategory_id,
          p.category_id,
        ]),
      );
  }
  if (kind === "variants" && (!id || data.unit_price !== undefined))
    need(
      /^\d{1,10}(\.\d{1,2})?$/.test(data.unit_price) &&
        Number(data.unit_price) > 0,
    );
  const row = await db.write(table, data, id);
  if (kind === "variants" && id && old.unit_price !== row.unit_price)
    await db.rows(
      "insert into price_audit_logs(variant_id,old_price,new_price,changed_by) values($1,$2,$3,$4)",
      [id, old.unit_price, row.unit_price, user.email],
    );
  return kind === "products"
    ? {
        ...row,
        variants: await db.rows(
          "select * from product_variants where product_id=$1",
          [row.id],
        ),
      }
    : row;
}
