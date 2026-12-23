import { openDB } from "idb";

import { storedCredentialSchema, type StoredCredential } from "./schema";

const database = "veilpass-credential-v1";
const storeName = "credentials";

async function db() { return openDB(database, 1, { upgrade(databaseHandle) { databaseHandle.createObjectStore(storeName); } }); }
export async function saveCredential(credential: StoredCredential): Promise<void> { const parsed = storedCredentialSchema.parse(credential); await (await db()).put(storeName, parsed, parsed.gateId); }
export async function loadCredential(gateId: string): Promise<StoredCredential | null> { const value = await (await db()).get(storeName, gateId); const parsed = storedCredentialSchema.safeParse(value); return parsed.success ? parsed.data : null; }
export async function deleteCredential(gateId: string): Promise<void> { await (await db()).delete(storeName, gateId); }

const probeKey = "__veilpass_storage_probe__";

/** Writes, reads and deletes a throwaway record, so enrollment can fail before it asks the wallet or the issuer for anything. */
export async function assertCredentialStorageWritable(): Promise<void> {
  const handle = await db();
  try {
    await handle.put(storeName, { probe: true }, probeKey);
    if (!(await handle.get(storeName, probeKey))) throw new Error("Credential storage did not return what was written");
  } finally {
    await handle.delete(storeName, probeKey).catch(() => undefined);
  }
}

const PERSIST_WAIT_MS = 5_000;

/**
 * Best effort. Returns whether the browser promises not to evict this origin's storage under pressure.
 * Firefox asks the visitor and never settles while that prompt is ignored, so the wait is bounded. A later yes still counts.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted?.()) return true;
    const unanswered = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), PERSIST_WAIT_MS); });
    return await Promise.race([navigator.storage.persist(), unanswered]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
