import { VeilPass, VeilPassError } from "@veilpass/sdk";

const veilpass = new VeilPass({ loginOrigin: window.LOGIN_ORIGIN });
const button = document.querySelector("#login");
const output = document.querySelector("#result");

async function showSession() {
  const session = await fetch("/api/session").then((response) => response.json());
  output.textContent = session.ok ? `Signed in as ${session.privateAppId}` : "Not signed in";
}

// Must run from a user gesture or the browser blocks the popup.
button.addEventListener("click", async () => {
  button.disabled = true;
  try {
    await veilpass.login({ gateId: window.GATE_ID });
    await showSession();
  } catch (error) {
    output.textContent = error instanceof VeilPassError ? `Login failed: ${error.code}` : "Login failed";
  } finally {
    button.disabled = false;
  }
});

showSession();
