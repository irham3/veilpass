import { stellarNetwork } from "./stellar/network";

/**
 * Browser-safe entry points for the deployed VeilPass experience.
 *
 * These are deliberately public configuration values: they identify web
 * origins, never credentials. Keeping them in one place prevents the
 * marketing site, hosted login, and both host demos from drifting apart.
 */
function origin(value: string | undefined, fallback: string) {
  return (value || fallback).replace(/\/$/, "");
}

function optionalOrigin(value: string | undefined) {
  return value ? origin(value, value) : null;
}

export type AppLinks = Readonly<{ home: string; login: string; appA: string; appB: string }>;

// An address without a network name is Mainnet.
const suffix = stellarNetwork.isMainnet ? "" : "-testnet";

export const publicAppLinks: AppLinks = {
  home: origin(process.env.NEXT_PUBLIC_VEILPASS_HOME_ORIGIN, "https://veilpass.dev"),
  login: origin(process.env.NEXT_PUBLIC_VEILPASS_LOGIN_ORIGIN, `https://login${suffix}.veilpass.dev`),
  appA: origin(process.env.NEXT_PUBLIC_VEILPASS_APP_A_ORIGIN, `https://app-a${suffix}.veilpass.dev`),
  appB: origin(process.env.NEXT_PUBLIC_VEILPASS_APP_B_ORIGIN, `https://app-b${suffix}.veilpass.dev`),
};

/**
 * Names this deployment used before and still answers on. A credential lives in the browser under the
 * login origin that issued it, so the earlier names keep linking to each other, not to the current ones.
 */
function readEarlierLinks(): AppLinks | null {
  const login = optionalOrigin(process.env.NEXT_PUBLIC_VEILPASS_EARLIER_LOGIN_ORIGIN);
  const appA = optionalOrigin(process.env.NEXT_PUBLIC_VEILPASS_EARLIER_APP_A_ORIGIN);
  const appB = optionalOrigin(process.env.NEXT_PUBLIC_VEILPASS_EARLIER_APP_B_ORIGIN);
  return login && appA && appB ? { home: publicAppLinks.home, login, appA, appB } : null;
}

const earlierLinks = readEarlierLinks();

const hostnameOf = (origin: string) => new URL(origin).hostname;
const withoutPort = (host: string | null) => host?.replace(/:\d+$/, "");

/** The set of origins the visitor is already on: the earlier names stay together, everyone else gets the current ones. */
export function appLinksFor(host: string | null): AppLinks {
  const hostname = withoutPort(host);
  if (!earlierLinks) return publicAppLinks;
  const { login, appA, appB } = earlierLinks;
  return [login, appA, appB].some((origin) => hostnameOf(origin) === hostname) ? earlierLinks : publicAppLinks;
}

/** Every hostname that serves the login pages. */
export const loginHostnames = [publicAppLinks, ...(earlierLinks ? [earlierLinks] : [])].map(({ login }) => hostnameOf(login));

/**
 * The same three origins on the other Stellar network, when this deployment has a twin there.
 * Unset means no switch link: a self-hosted gate usually runs on one network only.
 */
export const peerNetworkLinks = {
  login: optionalOrigin(process.env.NEXT_PUBLIC_VEILPASS_PEER_LOGIN_ORIGIN),
  appA: optionalOrigin(process.env.NEXT_PUBLIC_VEILPASS_PEER_APP_A_ORIGIN),
  appB: optionalOrigin(process.env.NEXT_PUBLIC_VEILPASS_PEER_APP_B_ORIGIN),
} as const;

export const enrollmentUrl = `${publicAppLinks.login}/dashboard/enroll`;

/** The shared guide lives on the Mainnet home, so a Testnet deployment asks it for the Testnet steps. */
export const demoGuideUrl = `${publicAppLinks.home}/demo${stellarNetwork.isMainnet ? "" : "?network=testnet"}`;

/** Hostnames that serve each demo app: the local development name, then the configured deployment and its earlier name. */
export const demoHostnames = {
  "app-a": ["app-a.localhost", hostnameOf(publicAppLinks.appA), ...(earlierLinks ? [hostnameOf(earlierLinks.appA)] : [])],
  "app-b": ["app-b.localhost", hostnameOf(publicAppLinks.appB), ...(earlierLinks ? [hostnameOf(earlierLinks.appB)] : [])],
} as const;

export function isDemoHost(host: string | null): boolean {
  const hostname = withoutPort(host);
  return Object.values(demoHostnames).flat().some((name) => name === hostname);
}

/** True on a network-bound service origin (login, enrollment, dashboard), false on the shared marketing home. */
export function isServiceHost(host: string | null): boolean {
  const hostname = withoutPort(host);
  return Boolean(hostname) && hostname !== hostnameOf(publicAppLinks.home);
}

// Developer feedback form (Google Forms). Not a VeilPass origin, so it lives outside publicAppLinks.
export const feedbackFormUrl =
  "https://docs.google.com/forms/d/e/1FAIpQLSewaIgpgMqC2saIaeUbdYmHr-5mqgTqzYRb6Flz72kFOPqDEQ/viewform";

export const githubRepoUrl = "https://github.com/irham3/veilpass";
