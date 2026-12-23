import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Where the current request came from, when it was not the web app. The
 * activity service adds it to every entry written while the request runs, so
 * changes made through an access token say so in the audit trail.
 */
export type ActivityOrigin = { via: "mcp"; tokenId: string; tokenName: string };

export const activityContext = new AsyncLocalStorage<ActivityOrigin>();
