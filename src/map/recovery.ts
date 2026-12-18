/**
 * How long the map waits, after the browser takes its drawing context away,
 * for the browser to hand it back before it builds itself anew, in milliseconds
 * (MapPanel).
 */
export const RESTORE_WAIT_MS = 3000

/** After a failure, the map tries again on its own after these waits, in milliseconds, then only on an event (MapStage). */
export const RETRY_MS = [4000, 15000, 60000]
