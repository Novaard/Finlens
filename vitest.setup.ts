/**
 * Test bootstrap.
 *
 * The server loads `.env` through `dotenv/config` in its entry point, but
 * vitest starts each test file without that entry. Loading it here means the
 * provider-credential tests read the same configuration the running app does,
 * instead of always failing as "not configured".
 */

import "dotenv/config";
