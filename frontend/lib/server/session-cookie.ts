/** Sessions are Secure in production. The `__Host-` prefix makes browsers refuse a cookie planted from a sibling subdomain or over HTTP (login CSRF). Loopback HTTP cannot set Secure cookies, so development keeps the plain name. */
export const sessionCookieSecure = () => process.env.NODE_ENV === "production";
export const sessionCookieName = () => (sessionCookieSecure() ? "__Host-vp_session" : "vp_session");
