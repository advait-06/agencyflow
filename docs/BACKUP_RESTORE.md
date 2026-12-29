# Database backup and restore

AgencyFlow keeps everything in one PostgreSQL database: customers, orders, order history,
catalogue, prices and price history, and administrator accounts. Take a backup before every upgrade
and at least once a day in production.

Commands below assume the Docker Compose setup. Values in `.env` (root) supply the user and database name.

## Take a backup

Create a compressed, custom-format backup inside the database container:

    docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > agencyflow-$(date +%Y%m%d-%H%M).dump

Check that the file is not empty:

    ls -lh agencyflow-*.dump

Store copies somewhere other than this machine (cloud storage, a second disk). Keep at least 14 daily
copies. Encrypt them if they leave the premises: they contain customer names and mobile numbers.

## Check a backup without touching the live database

Restore into a scratch database and count the rows:

    docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE agencyflow_check"
    docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d agencyflow_check --no-owner < agencyflow-YYYYMMDD-HHMM.dump
    docker compose exec -T db psql -U "$POSTGRES_USER" -d agencyflow_check -c "SELECT count(*) FROM orders"
    docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE agencyflow_check"

## Restore (replaces the live database)

Stop the API first so nothing writes while you restore:

    docker compose stop api

Create an empty database, then restore into it. Restoring into the live database replaces its contents, so
take a fresh backup of it first:

    docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE IF EXISTS agencyflow_restore"
    docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE agencyflow_restore OWNER \"$POSTGRES_USER\""
    docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d agencyflow_restore --no-owner < agencyflow-YYYYMMDD-HHMM.dump

When the restored copy checks out, point the API at it by changing `POSTGRES_DB` in `.env` to
`agencyflow_restore`, and start the API again:

    docker compose up -d api

The migration step at start-up brings an older backup up to the current schema. Check the schema
revision in the Database page of the dashboard, which should show the latest migration.

## After a restore

- Sign in as an administrator and check recent orders and the customer list.
- Customers' passwords and sessions come back with the database. Sessions that ended after the
  backup are not restored, so some staff may need to sign in again.
- Check the order number sequence: the next order must be higher than the last order in the backup.

## Migrations

    cd backend && alembic upgrade head        # apply every pending migration
    cd backend && alembic current             # show the revision in use
    cd backend && alembic downgrade -1        # reverse the last migration (take a backup first)

In Docker, migrations run automatically when the API starts. Never drop or reset the database to
apply a migration: every migration in this project keeps existing data.

## Never do this in production

- `DROP SCHEMA` or `TRUNCATE` on a live database.
- Deleting migration files that have already been applied.
- Restoring a backup over a database that is still receiving orders.
