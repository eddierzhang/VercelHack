import { boardChannel } from "@eve/board/channel";
import { defineSchedule } from "eve/schedules";

const board = boardChannel();

// Mondays at 07:00 Pacific. Posts in the Board channel the team watches, so the
// approval to publish happens in that thread.
export default defineSchedule({
  cron: "0 7 * * 1",
  timezone: "America/Los_Angeles",
  async run({ to, waitUntil, appAuth }) {
    const channel = process.env.RADAR_BOARD_CHANNEL ?? "radar";
    waitUntil(
      to(board, { channel, text: "Runway Radar: weekly run" }).send(
        "Run this week's Runway Radar: snapshot every competitor, record only material changes, " +
          "run the chains and predictions, build the brief, and ask for approval to publish it.",
        { auth: appAuth },
      ),
    );
  },
});
