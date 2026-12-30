# Mehkar Marketplace preview

Keep DATABASE_URL pointed at a separate marketplace login database. Set MEHKAR_SELLERS in the server environment to a JSON array of objects with slug, name and url. Each url must connect to a separate seller database with independent credentials. Never put these URLs in the client bundle. Provisioning is operator managed. Omitting MEHKAR_SELLERS keeps the existing single-store mode.

Run the backend migrations in all databases and apply server/market-schema.sql in each seller database. Bootstrap each seller separately with its own DATABASE_URL and administrator credentials via node server/bootstrap.mjs. Set the business name, address and invoice information in Settings. Seller administrators control only their own local staff and customer order records. Marketplace customer sign-in stays central. A purchase links to the central account UUID in the seller's orders without sharing credentials. Customers check out once per seller. Existing single-store account history needs a separate identity migration before converting a live store.

For loopback testing only, build the frontend and start node server/index.mjs with LOCAL_MARKET_PREVIEW=yes and PORT=5191. This serves dist on the same origin and permits local HTTP cookies. Leave the preview flag unset for HTTPS. The sample drawings in public/demo are for fictional preview listings.

## Wholesaler applications

Run server/applications.sql on the central database. Bootstrap the marketplace owner there with server/bootstrap.mjs. Its super_admin session at /super-admin uses a separate cookie and authentication database from seller accounts. Add empty, pre-migrated seller databases to MEHKAR_SELLERS with reserve set to true and unique stable slugs. Never reuse an assigned database or point multiple slugs at the same database. Reserved stores stay hidden until an approved application matches their local application marker. If capacity runs out, approvals remain pending until an operator supplies unused databases. No cloud resources are provisioned by the app.

Applicants use /sell to submit a business and check status with email plus a private application reference. There is no email sending or identity verification service. Review contact and business details independently before approval. The queue tracks new applications only. Existing configured sellers remain active.

For an existing Amrut Traders deployment, leave DATABASE_URL and INVOICE_SHOP in place for the original seller. Supply MEHKAR_DATABASES as a server secret containing a JSON object with hub (the new login database URL) and slots (an ordered list of empty seller database URLs). This takes precedence over MEHKAR_SELLERS. Only append to slots. Keep the order stable. Copy existing customer accounts with their UUIDs into the hub and populate market_account for linked historical orders. Never copy a seller administrator into the marketplace owner database.
