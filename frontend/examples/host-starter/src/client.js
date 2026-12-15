import { VeilPass, VeilPassError } from "@veilpass/sdk";

const veilpass = new VeilPass({ loginOrigin: window.LOGIN_ORIGIN });
const loginButton = document.querySelector("#login");
const logoutButton = document.querySelector("#logout");
const output = document.querySelector("#result");

async function showSession() {
  const session = await fetch("/api/session").then((response) => response.json());
  output.textContent = session.authenticated ? `Signed in as ${session.privateAppId}` : "Not signed in";
  logoutButton.hidden = !session.authenticated;
}

// Must run from a user gesture or the browser blocks the popup.
loginButton.addEventListener("click", async () => {
  loginButton.disabled = true;
  try {
    await veilpass.login({ gateId: window.GATE_ID });
    await showSession();
  } catch (error) {
    output.textContent = error instanceof VeilPassError ? `Login failed: ${error.code}` : "Login failed";
  } finally {
    loginButton.disabled = false;
  }
});

// The session cookie is HttpOnly, so only the server can clear it.
logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    await fetch("/api/session", { method: "DELETE" });
    await showSession();
  } catch {
    output.textContent = "Log out failed";
  } finally {
    logoutButton.disabled = false;
  }
});

showSession();
