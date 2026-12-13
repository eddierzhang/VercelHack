import { eveChannel } from "eve/channels/eve";
import { type AuthFn, localDev, vercelOidc } from "eve/channels/auth";

import { cookieHasToken } from "../../packages/engine/gate.ts";

// The web app's sign-in: a cookie set once the shared passcode (RADAR_PASSCODE) is entered.
// Everyone who has the passcode is one caller, "team". Without RADAR_PASSCODE set, no
// browser request is accepted in a deployment.
const passcode: AuthFn<Request> = async (request) => {
  if (!cookieHasToken(request.headers.get("cookie"), process.env.RADAR_PASSCODE)) return null;
  return { authenticator: "passcode", principalId: "team", principalType: "user", attributes: {} };
};

export default eveChannel({
  auth: [
    passcode,
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev` and `vercel dev`; ignored in production.
    localDev(),
  ],
});
