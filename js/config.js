/*
 * Per-deploy configuration.
 *
 * This file is loaded as a plain <script> (not a module) before any of the
 * ES-module entry points, so it can write directly to the global window
 * object.  Every other JS file reads the API base URL from window.API_BASE
 * via api.js — they never reference this file by name.
 *
 * Edit (or replace) the value below for each deploy.  For local development
 * point it at your `sam local start-api` endpoint (typically
 * http://localhost:3000); for production, point it at the deployed
 * API Gateway stage URL.
 *
 * The trailing slash is intentionally omitted; api.js prepends a leading
 * slash to each route segment.
 */
window.API_BASE = "http://localhost:3000";
