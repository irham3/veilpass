import type { StoredCredential } from "./schema";

export type SecretChoice =
  | { kind: "new" }
  | { kind: "reuse"; subjectSecret: string }
  | { kind: "ask-different"; existingTag: string }
  | { kind: "ask-unknown" };

/** A short label for the wallet, kept only in this browser and never sent anywhere. */
export function walletTagFor(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-6)}`;
}

/** Decides whether an enrollment keeps the stored secret, and with it every private ID. Expired credentials count: renewing one is the point. */
export function chooseSecret(existing: StoredCredential | null, address: string): SecretChoice {
  if (!existing) return { kind: "new" };
  if (!existing.walletTag) return { kind: "ask-unknown" };
  if (existing.walletTag === walletTagFor(address)) return { kind: "reuse", subjectSecret: existing.subjectSecret };
  return { kind: "ask-different", existingTag: existing.walletTag };
}
