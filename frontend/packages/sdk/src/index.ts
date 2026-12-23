import { challengeResponseSchema, normalizeOrigin, verifiedLoginSchema, verifyErrorSchema, type VeilPassErrorCode, type VerifiedLogin } from "@veilpass/shared";
import { validatePopupMessage } from "./channel";

export { resolveStellarNetwork, stellarNetworks, type StellarNetwork, type StellarNetworkName } from "@veilpass/shared";
export type { VeilPassErrorCode, VerifiedLogin } from "@veilpass/shared";

/** Long enough for a first-time visitor to enroll inside the login window before logging in. */
const DEFAULT_TIMEOUT_MS = 600_000;
/** Browsers keep a timer delay in a signed 32-bit integer and fire at once for anything larger. */
const MAX_TIMEOUT_MS = 2_147_483_647;
/** The login window asks again after enrollment. By then the first challenge may have expired, so fetch a new one. */
const CHALLENGE_REUSE_MS = 60_000;

/** Errors the SDK raises itself, as opposed to the codes your host routes return. */
export type VeilPassSdkErrorCode = "POPUP_BLOCKED" | "POPUP_CLOSED" | "TIMEOUT" | "INVALID_OPTIONS" | "LOGIN_IN_PROGRESS";
export type VeilPassLoginErrorCode = VeilPassErrorCode | VeilPassSdkErrorCode;

export class VeilPassError extends Error {
  // Assigned in the constructor: the package builds with lib ES2020, which has no ErrorOptions.
  readonly cause?: unknown;
  constructor(public readonly code: VeilPassLoginErrorCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "VeilPassError";
    if (options && "cause" in options) this.cause = options.cause;
  }
}

function requireOrigin(value: string, what: string): string {
  try { return normalizeOrigin(value); }
  catch (error) { throw new VeilPassError("INVALID_OPTIONS", `${what} is not a valid origin.`, { cause: error }); }
}

function requireTimeout(timeoutMs: number): void {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new VeilPassError("INVALID_OPTIONS", `timeoutMs must be a whole number of milliseconds from 1 to ${MAX_TIMEOUT_MS}.`);
  }
}

function unexpectedReply(response: Response, route: string, cause: unknown): VeilPassError {
  return new VeilPassError("SERVICE_UNAVAILABLE", `${route} returned an unexpected response (HTTP ${response.status}).`, { cause });
}

/**
 * Reads a reply from the host's own route. A documented `{ ok: false, error, requestId }` body keeps its code
 * whatever the HTTP status. Any other non-OK reply, or an OK reply that is not the expected body, becomes
 * SERVICE_UNAVAILABLE with the status in the message and the underlying problem as `cause`.
 */
async function readHostReply<T>(response: Response, route: string, parseSuccess: (body: unknown) => T): Promise<T> {
  let body: unknown;
  try { body = await response.json(); } catch (cause) { throw unexpectedReply(response, route, cause); }
  const documented = verifyErrorSchema.safeParse(body);
  if (documented.success) throw new VeilPassError(documented.data.error, `VeilPass login failed: ${documented.data.error}`);
  if (!response.ok) throw unexpectedReply(response, route, body);
  try { return parseSuccess(body); } catch (cause) { throw unexpectedReply(response, route, cause); }
}

function serviceError(error: unknown, fallback: string): VeilPassError {
  if (error instanceof VeilPassError) return error;
  return new VeilPassError("SERVICE_UNAVAILABLE", error instanceof Error ? error.message : fallback, { cause: error });
}

/** Centers the login window over the page that opens it, on whichever screen that page is. */
function centeredWindowFeatures(): string {
  const width = 520;
  const height = 720;
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
  return `popup,width=${width},height=${height},left=${left},top=${top}`;
}

export class VeilPass {
  private readonly loginOrigin: string;
  private loginInFlight = false;
  constructor({ loginOrigin }: { loginOrigin: string }) { this.loginOrigin = requireOrigin(loginOrigin, "loginOrigin"); }

  /** `onVerifying` runs once the login window has closed with a proof and your server is checking it. */
  async login({ gateId, timeoutMs = DEFAULT_TIMEOUT_MS, onVerifying }: { gateId: string; timeoutMs?: number; onVerifying?: () => void }): Promise<VerifiedLogin> {
    requireTimeout(timeoutMs);
    const hostOrigin = requireOrigin(window.location.origin, "This page's origin");
    // Every login shares one window name, so a second call would steal the first popup and its state.
    if (this.loginInFlight) throw new VeilPassError("LOGIN_IN_PROGRESS", "A VeilPass login window is already open. Finish or close it before starting another login.");
    this.loginInFlight = true;
    try { return await this.openLogin({ gateId, timeoutMs, hostOrigin, onVerifying }); }
    finally { this.loginInFlight = false; }
  }

  // Not async on purpose: window.open must run in the same tick as the click that called login().
  private openLogin({ gateId, timeoutMs, hostOrigin, onVerifying }: { gateId: string; timeoutMs: number; hostOrigin: string; onVerifying?: () => void }): Promise<VerifiedLogin> {
    const createChallenge = async () => {
      const response = await fetch("/api/challenges", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gateId }) });
      return readHostReply(response, "/api/challenges", (body) => challengeResponseSchema.parse(body));
    };
    const state = crypto.randomUUID();
    const url = new URL("/login", this.loginOrigin);
    url.searchParams.set("gateId", gateId);
    url.searchParams.set("state", state);
    url.searchParams.set("hostOrigin", hostOrigin);
    const popup = window.open(url, "veilpass-login", centeredWindowFeatures());
    if (!popup) throw new VeilPassError("POPUP_BLOCKED", "Allow the VeilPass login window and try again.");
    return new Promise((resolve, reject) => {
      let settled = false;
      let verificationStarted = false;
      let challengePromise: ReturnType<typeof createChallenge> | null = null;
      const stopTimers = () => {
        window.clearTimeout(timeout);
        window.clearInterval(closedPoll);
      };
      const cleanup = () => {
        settled = true;
        window.removeEventListener("message", onMessage);
        stopTimers();
      };
      let challengeRequestedAt = 0;
      const sendChallenge = () => {
        if (!challengePromise || Date.now() - challengeRequestedAt > CHALLENGE_REUSE_MS) {
          challengeRequestedAt = Date.now();
          challengePromise = createChallenge();
        }
        void challengePromise.then((challenge) => {
          if (!settled && !popup.closed) popup.postMessage({ type: "veilpass:challenge", state, challenge }, this.loginOrigin);
        }).catch((error: unknown) => {
          if (settled || verificationStarted) return;
          console.error("[VeilPass SDK] createChallenge failed:", error);
          cleanup();
          popup.close();
          reject(serviceError(error, "Could not create a login challenge"));
        });
      };
      const onMessage = (event: MessageEvent) => {
        if (event.origin === this.loginOrigin && event.source === popup && event.data?.type === "veilpass:ready" && event.data?.state === state) {
          sendChallenge();
          return;
        }
        const result = validatePopupMessage({ event, popup, loginOrigin: this.loginOrigin, state });
        if (!result || settled || verificationStarted) return;
        verificationStarted = true;
        // The host server consumes the challenge and creates the session while /api/verify runs, so from here
        // the verify reply decides the outcome. A closed window or the timeout must no longer reject the login.
        stopTimers();
        // The window has nothing left to do, so it does not stay open while the host server checks the proof.
        popup.close();
        void fetch("/api/verify", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result) })
          .then((response) => readHostReply(response, "/api/verify", (body) => verifiedLoginSchema.parse(body)))
          .then((verified) => { cleanup(); resolve(verified); })
          .catch((error: unknown) => {
            console.error("[VeilPass SDK] /api/verify failed:", error);
            cleanup(); reject(serviceError(error, "Verification unavailable"));
          });
        onVerifying?.();
      };
      const timeout = window.setTimeout(() => { cleanup(); popup.close(); reject(new VeilPassError("TIMEOUT", "VeilPass login timed out.")); }, timeoutMs);
      const closedPoll = window.setInterval(() => {
        if (!popup.closed) return;
        cleanup();
        reject(new VeilPassError("POPUP_CLOSED", "The VeilPass login window was closed before login finished."));
      }, 400);
      window.addEventListener("message", onMessage);
    });
  }
}
