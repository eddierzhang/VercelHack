// Portable Slack credentials: set SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET.
// Or run `eve add channel/slack` to manage the app through Vercel Connect instead.
import { slackChannel } from "eve/channels/slack";

export default slackChannel();
