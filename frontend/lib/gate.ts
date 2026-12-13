/** The gate this deployment enrolls into and logs in with. Inlined by Next, so set it at build time. */
export const defaultGateId = process.env.NEXT_PUBLIC_VEILPASS_GATE_ID?.trim() || "premium-holder";
