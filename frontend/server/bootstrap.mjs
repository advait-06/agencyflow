import { pool, password, email, clean } from "./core.mjs";
const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
const hash = await password(ADMIN_PASSWORD, ADMIN_PASSWORD);
const result = await pool.query(
  "insert into admin_users(id,email,display_name,role,password_hash) select gen_random_uuid(),$1,$2,'super_admin',$3 where not exists(select from admin_users) returning id",
  [email(ADMIN_EMAIL), clean(ADMIN_NAME), hash],
);
console.log("Owner accounts created", result.rowCount);
await pool.end();
