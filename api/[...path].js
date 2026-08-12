/**
 * Vercel serverless entry point for the API.
 *
 * Vercel has no long-running process, so Express can't listen on a port here.
 * Instead the app object is exported and Vercel invokes it per request —
 * server.js only calls listen() when it is run directly, which it isn't here.
 *
 * The filename is a catch-all on purpose. `/api/auth/login` has to arrive at
 * Express with its path intact, and a catch-all route preserves req.url. A
 * single `api/index.js` plus a rewrite would deliver every request as `/api`,
 * and every route would 404.
 *
 * frontend/dist is not part of this function's bundle, so the static-file
 * branch in server.js stays switched off and Vercel's CDN serves the built app
 * instead. Both are on the same origin, which is what keeps the SameSite=Lax
 * session cookie working.
 */

export { app as default } from "../backend/src/server.js";
