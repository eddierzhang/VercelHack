import { defineSchedule } from "eve/schedules";

import slack from "../channels/slack";

// Mondays at 07:00 New York time, before the market opens.
export default defineSchedule({
  cron: "0 7 * * 1",
  timezone: "America/New_York",
  async run({ to, waitUntil, appAuth }) {
    const channelId = process.env.STRESS_TEST_SLACK_CHANNEL;
    if (!channelId) {
      console.warn("STRESS_TEST_SLACK_CHANNEL is not set; skipping the weekly stress test.");
      return;
    }
    // Handler form, so the session has a Slack thread where someone can approve publishing.
    waitUntil(
      to(slack, { channelId }).send(
        "Run this week's portfolio stress test across all scenarios, build the report, " +
          "and ask for approval to publish it.",
        { auth: appAuth },
      ),
    );
  },
});
