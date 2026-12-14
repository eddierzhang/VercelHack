import { eveChannel } from "eve/channels/eve";
import { localDev, none, vercelOidc } from "eve/channels/auth";

export default eveChannel({
  auth: [
    // No sign-in: anyone who can open the site can start a run and talk to the agent.
    none(),
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev` and `vercel dev`; ignored in production.
    localDev(),
  ],
});
