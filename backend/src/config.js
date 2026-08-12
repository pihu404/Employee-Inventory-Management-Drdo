/**
 * Configuration, read once at startup.
 *
 * Fails fast on a missing JWT_SECRET rather than booting with a default —
 * a predictable signing key would let anyone mint an admin session.
 */

import "dotenv/config";

import { appConnection } from "./connection.js";

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Copy backend/.env.example to backend/.env and fill it in.`
    );
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT || 4000),

  // A connection string when one is set (hosted), discrete PG* vars otherwise
  // (local). Either way this is the unprivileged role — see connection.js.
  db: appConnection(),

  jwtSecret: required("JWT_SECRET"),
  sessionHours: Number(process.env.SESSION_HOURS || 12),
  defaultPassword: process.env.DEFAULT_PASSWORD || "drdo@1234",

  isProduction: process.env.NODE_ENV === "production",
};
