const messages: Record<string, string> = {
  POPUP_BLOCKED: "Your browser blocked the login window. Allow pop-ups for this site, then try again.",
  POPUP_CLOSED: "The login window was closed before login finished. Nothing was shared with this app.",
  TIMEOUT: "The login window was open for 10 minutes without a result. Try again.",
  CHALLENGE_EXPIRED: "This login request expired before it was accepted. Try again. You do not need to enroll again.",
  CHALLENGE_SPENT: "This login request was already used. Try again to get a new one.",
  CREDENTIAL_EXPIRED: "Your VeilPass credential has expired. Renew it with Freighter using the same wallet, and apps keep seeing the same private ID.",
  CREDENTIAL_REVOKED: "Your VeilPass credential was revoked, so this app cannot let you in.",
  STALE_EPOCH: "The gate moved to a new period. Enroll again, then log in.",
  PROOF_INVALID: "The proof did not pass this app's check. Try again, or enroll again if it keeps failing.",
  RATE_LIMITED: "Too many attempts in a short time. Wait a minute, then try again.",
};

/** Turns an SDK error code into a sentence a visitor can act on. */
export function loginFailureMessage(code: string): string {
  return messages[code] ?? "The login service is not responding. Wait a moment, then try again.";
}
