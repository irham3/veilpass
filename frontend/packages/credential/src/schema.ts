import { z } from "zod";

const field = z.string().regex(/^[a-f0-9]{64}$/);

export const credentialWitnessSchema = z.object({
  credentialRoot: field,
  leafIndex: z.number().int().min(0).max(65_535),
  leafNonce: field,
  merklePath: z.array(field).length(16),
  pathIsRight: z.array(z.boolean()).length(16),
  revocationHash: field,
}).strict();

export const issuedCredentialSchema = z.object({
  gateId: z.string(),
  epoch: z.number().int().positive(),
  commitment: field,
  credentialRoot: field,
  // Credentials issued before leaf indexes were persisted remain valid. A
  // fresh witness supplies the index and the next local save upgrades them.
  leafIndex: z.number().int().min(0).max(65_535).optional(),
  leafNonce: field,
  merklePath: z.array(field).length(16),
  pathIsRight: z.array(z.boolean()).length(16),
  revocationHash: field,
  expiresAt: z.string().datetime(),
  issuerPublicKey: z.string(),
  issuerSignature: z.string(),
}).strict();
// The subject secret, the salt and the wallet tag never leave this browser.
// walletTag is optional: credentials saved before renewal existed have none.
export const storedCredentialSchema = issuedCredentialSchema.extend({ subjectSecret: z.string(), credentialSalt: field, storedAt: z.string().datetime(), walletTag: z.string().min(1).max(40).optional() }).strict();
export type IssuedCredential = z.infer<typeof issuedCredentialSchema>;
export type StoredCredential = z.infer<typeof storedCredentialSchema>;
