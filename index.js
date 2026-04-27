const fs = require('fs');
const path = require('path');
const BlazeWebSocket = require('./BlazeWebSocket');
const BlazeAPI = require('./BlazeAPI');
const SponsorshipManager = require('./SponsorshipManager');
const parseDateTime = require('./parseDateTime');

// Load config
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf-8'));

const blazeAPI = new BlazeAPI(config.blaze);
const blazeWS = new BlazeWebSocket(config.blaze, blazeAPI);
const manager = new SponsorshipManager();

// ── Chat command handling ──────────────────────────────────────────────

async function sendReply(message) {
  await blazeWS.sendChatMessage(config.blaze.channelId, message);
}

async function handleCommand(data) {
  const { text, username, userChannelId, channelId } = data;

  // Only respond to messages in our channel
  if (channelId !== config.blaze.channelId) return;

  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  // ── !register [day] [time] [description] ──────────────────────────
  // All args are optional. Example: !register Saturday 8pm Playing Valorant ranked
  if (lower.startsWith('!register')) {
    const args = trimmed.substring('!register'.length).trim();

    let details = null;
    if (args) {
      const parsed = parseDateTime(args);
      if (parsed.error) {
        await sendReply(`@${username} ${parsed.error}`);
        return;
      }
      details = { dayOfWeek: parsed.dayOfWeek, date: parsed.date, time: parsed.time, description: parsed.remaining };
    }

    const result = manager.register(username, userChannelId, details);

    if (result.alreadyRegistered) {
      await sendReply(`@${username} You're already registered! Use !changetime, !changedetails, or !changeevent to update your event info.`);
    } else {
      const detailsMsg = details
        ? manager.formatDetails(details)
        : 'Use !changeevent to set your day/time/details when ready.';
      await sendReply(`@${username} You're registered for Spotlight Sponsorship! ${detailsMsg}`);
    }
    return;
  }

  // ── !unregister ──────────────────────────────────────────────────
  if (lower === '!unregister') {
    const removed = manager.unregister(username);
    if (removed) {
      await sendReply(`@${username} You've been removed from the sponsorship list.`);
    } else {
      await sendReply(`@${username} You're not currently registered.`);
    }
    return;
  }

  // ── !changetime <date> <time> ────────────────────────────────────
  if (lower.startsWith('!changetime')) {
    const args = trimmed.substring('!changetime'.length).trim();

    if (!args) {
      await sendReply(`@${username} Usage: !changetime <date> <time> — Example: !changetime Sunday 3pm`);
      return;
    }

    const parsed = parseDateTime(args);
    if (parsed.error) {
      await sendReply(`@${username} ${parsed.error}`);
      return;
    }

    const updated = manager.changeTime(username, { dayOfWeek: parsed.dayOfWeek, date: parsed.date, time: parsed.time });
    if (updated) {
      await sendReply(`@${username} Your event time has been updated! ${manager.formatDetails(updated.details)}`);
    } else {
      await sendReply(`@${username} You're not registered yet. Use !register first.`);
    }
    return;
  }

  // ── !changedetails <description> ───────────────────────────────
  if (lower.startsWith('!changedetails')) {
    const args = trimmed.substring('!changedetails'.length).trim();

    if (!args) {
      await sendReply(`@${username} Usage: !changedetails <description> — Example: !changedetails Valorant ranked grind`);
      return;
    }

    const updated = manager.changeTime(username, { description: args });
    if (updated) {
      await sendReply(`@${username} Your event details have been updated! ${manager.formatDetails(updated.details)}`);
    } else {
      await sendReply(`@${username} You're not registered yet. Use !register first.`);
    }
    return;
  }

  // ── !changeevent <date> <time> <description> ──────────────────
  if (lower.startsWith('!changeevent')) {
    const args = trimmed.substring('!changeevent'.length).trim();

    if (!args) {
      await sendReply(`@${username} Usage: !changeevent <date> <time> <description> — Example: !changeevent Sunday 3pm Chill art stream`);
      return;
    }

    const parsed = parseDateTime(args);
    if (parsed.error) {
      await sendReply(`@${username} ${parsed.error}`);
      return;
    }

    const updated = manager.changeTime(username, { dayOfWeek: parsed.dayOfWeek, date: parsed.date, time: parsed.time, description: parsed.remaining });
    if (updated) {
      await sendReply(`@${username} Your event has been updated! ${manager.formatDetails(updated.details)}`);
    } else {
      await sendReply(`@${username} You're not registered yet. Use !register first.`);
    }
    return;
  }

  // ── !list ────────────────────────────────────────────────────────
  if (lower === '!list') {
    const registrations = manager.getRegistrations();
    if (registrations.length === 0) {
      await sendReply('No streamers are currently registered for sponsorship.');
      return;
    }

    const names = registrations.map((r) => r.username).join(', ');
    await sendReply(`Registered streamers (${registrations.length}): ${names}`);
    return;
  }

  // ── !spotlight ───────────────────────────────────────────────────
  if (lower === '!spotlight') {
    const current = manager.getCurrentSpotlight();
    const next = manager.getNextSpotlight();

    if (!current && !next) {
      await sendReply('No spotlight sponsorship has been selected yet. Stay tuned!');
      return;
    }

    let msg = '';

    if (current) {
      msg += `This week's Spotlight: ${current.username} — ${manager.formatDetails(current.details, current.selectedAt)}`;
    }

    if (next) {
      if (msg) msg += ' || ';
      msg += `Next week's Spotlight: ${next.username} — ${manager.formatDetails(next.details, next.preSelectedAt)}`;
    }

    await sendReply(msg);
    return;
  }

  // ── !sponsored ──────────────────────────────────────────────────
  if (lower === '!sponsored') {
    const sponsored = manager.getPreviouslySponsored();
    if (sponsored.length === 0) {
      await sendReply('No one has been sponsored yet.');
      return;
    }

    const names = sponsored.map((s) => s.username).join(', ');
    await sendReply(`Previously sponsored (${sponsored.length}): ${names}`);
    return;
  }

  // ── !setspotlight <current|next> <username> (admin only) ────────
  if (lower.startsWith('!setspotlight')) {
    if (!isAdmin(username)) {
      await sendReply(`@${username} Only admins can use !setspotlight.`);
      return;
    }

    const args = trimmed.substring('!setspotlight'.length).trim();
    if (!args) {
      await sendReply(`@${username} Usage: !setspotlight <current|next> <username>`);
      return;
    }

    const parts = args.split(/\s+/);
    const slot = parts[0]?.toLowerCase();
    const targetUsername = parts.slice(1).join(' ');

    if (!slot || !targetUsername || (slot !== 'current' && slot !== 'next')) {
      await sendReply(`@${username} Usage: !setspotlight <current|next> <username>`);
      return;
    }

    // Auto-register the target if not already registered
    manager.ensureRegistered(targetUsername);

    if (slot === 'current') {
      const result = manager.setSpotlight(targetUsername);
      if (!result) {
        await sendReply(`@${username} Could not set "${targetUsername}" as spotlight.`);
        return;
      }

      await sendReply(`This week's Spotlight has been set to: ${result.username}! ${manager.formatDetails(result.details, result.selectedAt)}`);

      if (result.userChannelId) {
        await blazeWS.sendChatMessage(
          result.userChannelId,
          `Congratulations ${result.username}! You've been selected for this week's Spotlight Sponsorship! Details: ${manager.formatDetails(result.details, result.selectedAt)}`
        );
      }
    } else {
      const result = manager.setNextSpotlight(targetUsername);
      if (!result) {
        await sendReply(`@${username} Could not set "${targetUsername}" as next week's spotlight.`);
        return;
      }

      await sendReply(`Next week's Spotlight has been set to: ${result.username}! ${manager.formatDetails(result.details, result.preSelectedAt)}`);
    }
    return;
  }

  // ── !pick (admin only) — randomly fill the next open slot ──────
  if (lower === '!pick') {
    if (!isAdmin(username)) {
      await sendReply(`@${username} Only admins can use !pick.`);
      return;
    }

    await runManualPick();
    return;
  }

  // ── !remove <current|next> (admin only) ─────────────────────────
  if (lower.startsWith('!remove')) {
    if (!isAdmin(username)) {
      await sendReply(`@${username} Only admins can use !remove.`);
      return;
    }

    const slot = trimmed.substring('!remove'.length).trim().toLowerCase();
    if (slot !== 'current' && slot !== 'next') {
      await sendReply(`@${username} Usage: !remove <current|next>`);
      return;
    }

    const removed = manager.removeSpotlight(slot);
    if (!removed) {
      await sendReply(`@${username} No one is set for ${slot === 'current' ? 'this' : 'next'} week.`);
    } else {
      await sendReply(`${removed.username} has been removed from ${slot === 'current' ? 'this' : 'next'} week's spotlight.`);
    }
    return;
  }

  // ── !rules ──────────────────────────────────────────────────────
  if (lower === '!rules') {
    await sendReply(
      'Spotlight Sponsorship Rules: ' +
      '1) Low effort streamers are not eligible and can be removed at the sponsor\'s discretion. ' +
      '2) Event details are optional but the date and time must be set before the event so the stream can be reviewed. ' +
      '3) A VOD must be available in case the sponsor is unable to attend the event live. ' +
      '4) All events must provide fair and reasonable guidelines that give everyone an opportunity to win. ' +
      '5) Handpicking specific individuals is not permitted and may result in a forfeit of the sponsor\'s commitment of votes or other rewards. ' +
      '6) Sponsored streamers are ineligible to participate and/or receive prizes for an event they are hosting. ' +
      '7) Once sponsored, you are removed from the pool until all registered streamers have been sponsored.'
    );
    return;
  }

  // ── !prize ──────────────────────────────────────────────────────
  if (lower === '!prize') {
    await sendReply(`Spotlight Sponsorship Prize: ${config.prize.description}`);
    return;
  }

  // ── !help ────────────────────────────────────────────────────────
  if (lower === '!help' || lower === '!commands') {
    await sendReply(
      'Commands: !register [day] [time] [description] | !changetime <date> <time> | !changedetails <description> | !changeevent <date> <time> <description> | !unregister | !list | !spotlight | !sponsored | !prize | !rules | !help'
    );
    return;
  }
}

// ── Admin check ────────────────────────────────────────────────────────

function isAdmin(username) {
  return config.admins.some((a) => a.toLowerCase() === username.toLowerCase());
}

// ── Weekly selection ───────────────────────────────────────────────────

// Called by the scheduled Monday timer — rotates the week forward
async function runScheduledSelection() {
  // Promote next to current (or fresh pick if no next), then pick a new next
  const selected = manager.promoteNext();

  if (!selected) {
    await sendReply('No streamers are registered for sponsorship. Use !register to sign up!');
    return;
  }

  console.log(`Scheduled weekly selection: ${selected.username}`);

  await sendReply(
    `This week's Spotlight Sponsorship goes to: ${selected.username}! ${manager.formatDetails(selected.details, selected.selectedAt)}`
  );

  if (selected.userChannelId) {
    await blazeWS.sendChatMessage(
      selected.userChannelId,
      `Congratulations ${selected.username}! You've been selected for this week's Spotlight Sponsorship! Details: ${manager.formatDetails(selected.details, selected.selectedAt)}`
    );
  }

  const next = manager.getNextSpotlight();
  if (next) {
    await sendReply(`Next week's Spotlight: ${next.username} — ${manager.formatDetails(next.details, next.preSelectedAt)}`);
  }
}

// Called by !pick — fills whichever slot is empty without rotating
async function runManualPick() {
  const current = manager.getCurrentSpotlight();
  const next = manager.getNextSpotlight();

  if (current && next) {
    await sendReply('Both slots are filled. Use !setspotlight <current|next> <username> to override.');
    return;
  }

  if (!current) {
    const selected = manager.promoteNext();

    if (!selected) {
      await sendReply('No streamers are registered for sponsorship. Use !register to sign up!');
      return;
    }

    console.log(`Manual pick (current): ${selected.username}`);

    await sendReply(
      `This week's Spotlight Sponsorship goes to: ${selected.username}! ${manager.formatDetails(selected.details, selected.selectedAt)}`
    );

    if (selected.userChannelId) {
      await blazeWS.sendChatMessage(
        selected.userChannelId,
        `Congratulations ${selected.username}! You've been selected for this week's Spotlight Sponsorship! Details: ${manager.formatDetails(selected.details, selected.selectedAt)}`
      );
    }

    const newNext = manager.getNextSpotlight();
    if (newNext) {
      await sendReply(`Next week's Spotlight: ${newNext.username} — ${manager.formatDetails(newNext.details, newNext.preSelectedAt)}`);
    }
  } else {
    const selected = manager.selectNextStreamer();
    if (!selected) {
      await sendReply('No eligible streamers to pick from. Use !register to sign up!');
      return;
    }

    console.log(`Manual pick (next): ${selected.username}`);
    await sendReply(`Next week's Spotlight: ${selected.username} — ${manager.formatDetails(selected.details, selected.preSelectedAt)}`);
  }
}

// ── Scheduled weekly selection timer ───────────────────────────────────

function getNextSelectionTime() {
  const { dayOfWeek, hour, minute, timezone } = config.selection;

  // Calculate the next occurrence of the configured day/time
  const now = new Date();

  // Create a date string in the target timezone to figure out the current local time
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const getPart = (type) => parts.find((p) => p.type === type)?.value;

  const localYear = parseInt(getPart('year'));
  const localMonth = parseInt(getPart('month')) - 1;
  const localDay = parseInt(getPart('day'));
  const localHour = parseInt(getPart('hour'));
  const localMinute = parseInt(getPart('minute'));
  const localDow = new Date(localYear, localMonth, localDay).getDay();

  // Days until next target day
  let daysUntil = dayOfWeek - localDow;
  if (daysUntil < 0 || (daysUntil === 0 && (localHour > hour || (localHour === hour && localMinute >= minute)))) {
    daysUntil += 7;
  }

  // Build the target date in local timezone terms, then convert to UTC
  const targetLocal = new Date(localYear, localMonth, localDay + daysUntil);
  targetLocal.setHours(hour, minute, 0, 0);

  // Approximate offset: difference between UTC now and local now
  const utcNow = now.getTime();
  const localNowApprox = new Date(localYear, localMonth, localDay, localHour, localMinute).getTime();
  const offsetMs = utcNow - localNowApprox;

  const targetUTC = new Date(targetLocal.getTime() + offsetMs);

  return targetUTC;
}

function scheduleWeeklySelection() {
  const nextTime = getNextSelectionTime();
  const msUntil = nextTime.getTime() - Date.now();

  console.log(`Next weekly selection scheduled for: ${nextTime.toISOString()} (in ${Math.round(msUntil / 1000 / 60)} minutes)`);

  setTimeout(async () => {
    await runScheduledSelection();
    // Schedule the next one
    scheduleWeeklySelection();
  }, msUntil);
}

// ── Startup ────────────────────────────────────────────────────────────

async function main() {
  console.log('=== Spotlight Sponsorship Bot ===');

  // If there's no next streamer pre-selected, select one on startup
  if (!manager.getNextSpotlight() && manager.getRegistrations().length > 0) {
    manager.selectNextStreamer();
    const next = manager.getNextSpotlight();
    if (next) {
      console.log(`Pre-selected next spotlight: ${next.username}`);
    }
  }

  // Connect to Blaze
  try {
    await blazeWS.connect();
  } catch (error) {
    console.error('Failed to connect:', error.message);
    process.exit(1);
  }

  // Listen for chat messages
  blazeWS.on('chatMessage', async (data) => {
    try {
      await handleCommand(data);
    } catch (error) {
      console.error('Error handling command:', error.message);
    }
  });

  // Handle disconnection with reconnect
  blazeWS.on('disconnected', async (reason) => {
    console.log(`Disconnected (${reason}), reconnecting in 5 seconds...`);
    setTimeout(async () => {
      try {
        await blazeWS.connect();
      } catch (error) {
        console.error('Reconnection failed:', error.message);
      }
    }, 5000);
  });

  // Schedule weekly selection
  scheduleWeeklySelection();

  // Announce bot is online
  await sendReply('Spotlight Sponsorship Bot is online! Type !help for commands.');

  console.log('Bot is running. Listening for commands...');
  console.log(`Current registrations: ${manager.getRegistrations().length}`);
  console.log(`Previously sponsored: ${manager.getPreviouslySponsored().length}`);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
