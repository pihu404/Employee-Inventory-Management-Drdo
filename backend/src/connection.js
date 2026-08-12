/**
 * Where the database is, and how to reach it.
 *
 * Two ways to point at one, and they can't be mixed:
 *
 *   - DATABASE_URL / ADMIN_DATABASE_URL — one connection string. This is what
 *     hosted providers (Neon, Render, Supabase) hand you, and what the Render
 *     deployment uses.
 *   - PGHOST / PGUSER / ... — discrete variables, for a local install.
 *
 * The two roles stay separate in both modes, and that separation is the whole
 * security model: Postgres exempts a table's owner from its own row-level
 * security, so the API must never connect as the role that created the tables.
 * ADMIN_* owns the schema and is used only by migrate/seed; DATABASE_URL is the
 * unprivileged `eims_app` role the running API uses.
 */

/**
 * Managed providers require TLS. Their certificates are publicly trusted, so
 * the chain is verified rather than accepted blindly — `rejectUnauthorized:
 * false` would leave the connection open to interception, which matters more
 * here than usual because every query carries session identity.
 *
 * A local server on the same machine has no TLS and needs none.
 */
function sslFor(connectionString) {
  const mode = process.env.PGSSLMODE;

  if (mode === "disable") return false;
  if (mode === "no-verify") return { rejectUnauthorized: false };

  return connectionString ? { rejectUnauthorized: true } : false;
}

function fromParts(user, password, database) {
  return {
    host: process.env.PGHOST || "localhost",
    port: Number(process.env.PGPORT || 5432),
    database: database || process.env.PGDATABASE || "eims",
    user,
    password,
    ssl: sslFor(null),
  };
}

/** The unprivileged role the API runs as. Subject to every RLS policy. */
export function appConnection() {
  const url = process.env.DATABASE_URL;

  if (url) return { connectionString: url, ssl: sslFor(url) };

  return fromParts(
    process.env.PGUSER || "eims_app",
    process.env.PGPASSWORD || ""
  );
}

/** The owning role. Used by migrate and seed, never by the server. */
export function adminConnection(database) {
  const url = process.env.ADMIN_DATABASE_URL;

  if (url) return { connectionString: url, ssl: sslFor(url) };

  return fromParts(
    process.env.ADMIN_PGUSER || "postgres",
    process.env.ADMIN_PGPASSWORD || "postgres",
    database
  );
}

/**
 * The application role's name and password, whichever way it was configured.
 *
 * migrate needs these separately from the connection itself: 01_schema.sql
 * creates `eims_app` with a placeholder password, and migrate then sets the
 * real one. With DATABASE_URL the credentials live inside the URL, so they're
 * read back out of it rather than from PGUSER/PGPASSWORD, which are unset in
 * that mode.
 */
export function appRole() {
  const url = process.env.DATABASE_URL;

  if (url) {
    try {
      const parsed = new URL(url);
      return {
        user: decodeURIComponent(parsed.username) || "eims_app",
        password: decodeURIComponent(parsed.password),
      };
    } catch {
      return { user: "eims_app", password: "" };
    }
  }

  return {
    user: process.env.PGUSER || "eims_app",
    password: process.env.PGPASSWORD || "",
  };
}

/**
 * True when the admin role is configured by connection string, which means a
 * hosted provider created the database for us — `create database` is then both
 * unnecessary and, on some providers, not permitted.
 */
export function adminDatabaseIsProvisioned() {
  return Boolean(process.env.ADMIN_DATABASE_URL);
}

/** Host/database for log lines, without ever printing the password. */
export function describe(connection) {
  if (connection.connectionString) {
    try {
      const url = new URL(connection.connectionString);
      return `${url.username}@${url.hostname}${url.pathname}`;
    } catch {
      return "(connection string)";
    }
  }

  return `${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
}
