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

/** Best effort. Returns whether the browser promises not to evict this origin's storage under pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted?.()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}
