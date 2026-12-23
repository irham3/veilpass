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

export const publicAppLinks = {
  home: origin(process.env.NEXT_PUBLIC_VEILPASS_HOME_ORIGIN, "https://veilpass.dev"),
  login: origin(process.env.NEXT_PUBLIC_VEILPASS_LOGIN_ORIGIN, "https://login.veilpass.dev"),
  appA: origin(process.env.NEXT_PUBLIC_VEILPASS_APP_A_ORIGIN, "https://app-a.veilpass.dev"),
  appB: origin(process.env.NEXT_PUBLIC_VEILPASS_APP_B_ORIGIN, "https://app-b.veilpass.dev"),
} as const;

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

/** The shared guide lives on the Testnet home, so a Mainnet deployment asks it for the Mainnet steps. */
export const demoGuideUrl = `${publicAppLinks.home}/demo${stellarNetwork.isMainnet ? "?network=mainnet" : ""}`;

/** Hostnames that serve each demo app: the local development name, then the configured deployment. */
export const demoHostnames = {
  "app-a": ["app-a.localhost", new URL(publicAppLinks.appA).hostname],
  "app-b": ["app-b.localhost", new URL(publicAppLinks.appB).hostname],
} as const;

export function isDemoHost(host: string | null): boolean {
  const hostname = host?.replace(/:\d+$/, "");
  return Object.values(demoHostnames).flat().some((name) => name === hostname);
}

/** True on a network-bound service origin (login, enrollment, dashboard), false on the shared marketing home. */
export function isServiceHost(host: string | null): boolean {
  const hostname = host?.replace(/:\d+$/, "");
  return Boolean(hostname) && hostname !== new URL(publicAppLinks.home).hostname;
}

// Developer feedback form (Google Forms). Not a VeilPass origin, so it lives outside publicAppLinks.
export const feedbackFormUrl =
  "https://docs.google.com/forms/d/e/1FAIpQLSewaIgpgMqC2saIaeUbdYmHr-5mqgTqzYRb6Flz72kFOPqDEQ/viewform";

export const githubRepoUrl = "https://github.com/irham3/veilpass";
