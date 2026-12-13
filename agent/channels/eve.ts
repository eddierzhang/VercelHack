import { eveChannel } from "eve/channels/eve";
import { localDev, none, vercelOidc } from "eve/channels/auth";

export default eveChannel({
  auth: [
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev` and the REPL; ignored in production.
    localDev(),
    // Public demo: anyone who can open the site can run the agent, and all
    // anonymous visitors count as one caller. Replace with your app's auth
    // provider (Auth.js, Clerk, Sign in with Vercel) before handling private data.
    none(),
  ],
});
