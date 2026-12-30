import bcrypt from "bcryptjs";
import {
  adminFields,
  token,
  digest,
  need,
  found,
  mobile,
  clean,
  password,
  email,
  fail,
} from "./core.mjs";
const profile =
  "select a.customer_id,a.owner_name,a.email,a.is_active,a.created_at,a.last_login_at,c.mobile_normalized mobile,c.shop_name,c.first_order_at,c.last_order_at from customer_accounts a join customers c on c.id=a.customer_id where a.id=$1";
export async function session(ctx, kind, optional = false) {
  const { req, res, db, b, name, method } = ctx;
  const admin = kind === "admin",
    table = admin ? "admin_users" : "customer_accounts",
    cookie = "agencyflow_" + (ctx.kind==="platform"?"platform":kind);
  const info = admin
    ? "select " + adminFields + " from admin_users where id=$1"
    : profile;
  const opts = { httpOnly: true, secure: process.env.LOCAL_MARKET_PREVIEW!=="yes", sameSite: "lax", path: "/" };
  const reply = async (s) => {
    const user = found(await db.one(info, [s.subject_id]));
    return {
      ...(admin
        ? { authenticated: true, user, role: user.role }
        : { profile: user }),
      csrf_token: s.csrf_token,
      expires_at: s.expires_at,
    };
  };
  if (
    !optional &&
    method === "POST" &&
    (name === "login" || (!admin && name === "register"))
  ) {
    let id;
    if (name === "register") {
      const hash = await password(b.password, b.confirm_password, 8);
      const customer = await db.one(
        "insert into customers(id,mobile_normalized,shop_name) values(gen_random_uuid(),$1,$2) on conflict(mobile_normalized) do update set shop_name=excluded.shop_name returning id",
        [mobile(b.mobile), clean(b.shop_name)],
      );
      id = (
        await db.write(table, {
          customer_id: customer.id,
          owner_name: clean(b.owner_name),
          email: b.email ? email(b.email) : null,
          password_hash: hash,
        })
      ).id;
      res.status(201);
    } else {
      let a = await db.one(
        admin
          ? "select * from admin_users where email=$1"
          : "select a.* from customer_accounts a join customers c on a.customer_id=c.id where c.mobile_normalized=$1",
        [admin ? email(b.email) : mobile(b.mobile)],
      );
      need(
        a?.is_active &&
          !(a.locked_until > new Date()) &&
          typeof b.password === "string" &&
          Buffer.byteLength(b.password) <= 72 &&
          (await bcrypt.compare(b.password, a.password_hash)),
        401,
        "Invalid sign-in details",
      );
      id = a.id;
    }
    await db.rows("update " + table + " set last_login_at=now() where id=$1", [
      id,
    ]);
    const raw = token(),
      ttl = admin ? 43200 : 2592000;
    const s = await db.one(
      "insert into auth_sessions(id,subject_type,subject_id,token_hash,csrf_token,expires_at) values(gen_random_uuid(),$1,$2,$3,$4,now()+$5 * interval '1 second') returning *",
      [kind, id, digest(raw), token(), ttl],
    );
    res.cookie(cookie, raw, { ...opts, maxAge: ttl * 1000 });
    return reply(s);
  }
  const raw = req.cookies[cookie];
  if (optional && !raw) return;
  const s =
    raw &&
    (await db.one(
      "select s.* from auth_sessions s join " +
        table +
        " a on a.id=s.subject_id where a.is_active and s.token_hash=$1 and s.subject_type=$2 and s.revoked_at is null and s.expires_at>now()",
      [digest(raw), kind],
    ));
  if (!s && optional) return;
  need(s, 401, "Sign in to continue");
  if (method !== "GET")
    need(
      s.csrf_token === req.get("X-CSRF-Token"),
      403,
      "Refresh the page and try again",
    );
  ctx.auth = s;
  ctx.user = await db.one(info, [s.subject_id]);
  if (optional) return;
  if (method === "GET" && name === "session") return reply(s);
  if (method === "POST" && name === "logout") {
    await db.rows("delete from auth_sessions where id=$1", [s.id]);
    res.clearCookie(cookie, opts);
    return { logged_out: true };
  }
  if (!admin && name === "profile") {
    if (method === "GET") return ctx.user;
    if (method === "PATCH") {
      await db.write(
        "customers",
        { shop_name: clean(b.shop_name) },
        ctx.user.customer_id,
      );
      await db.write(
        table,
        {
          owner_name: clean(b.owner_name),
          email: b.email ? email(b.email) : null,
        },
        s.subject_id,
      );
      return db.one(profile, [s.subject_id]);
    }
  }
  if (name === (admin ? "me/password" : "password") && method === "POST") {
    const a = await db.one(
      "select password_hash from " + table + " where id=$1 for update",
      [s.subject_id],
    );
    need(
      typeof b.current_password === "string" &&
        (await bcrypt.compare(b.current_password, a.password_hash)),
      403,
      "Incorrect password",
    );
    await db.write(
      table,
      {
        password_hash: await password(
          b.new_password,
          b.confirm_password,
          admin ? 12 : 8,
        ),
        password_changed_at: new Date(),
      },
      s.subject_id,
    );
    const others = await db.rows(
      "delete from auth_sessions where subject_id=$1 and id<>$2 returning id",
      [s.subject_id, s.id],
    );
    return { ok: true, other_sessions_revoked: others.length };
  }
  if (admin && name === "me/sessions/revoke-all" && method === "POST") {
    res.clearCookie(cookie, opts);
    return {
      revoked: (
        await db.rows(
          "delete from auth_sessions where subject_id=$1 returning id",
          [s.subject_id],
        )
      ).length,
    };
  }
}
