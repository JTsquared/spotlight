const fs = require('fs');
const path = require('path');

const REGISTRATIONS_FILE = path.join(__dirname, 'registrations.json');
const SPONSORED_FILE = path.join(__dirname, 'previouslySponsored.json');
const STATE_FILE = path.join(__dirname, 'state.json');

class SponsorshipManager {
  constructor() {
    this.registrations = this.loadJSON(REGISTRATIONS_FILE, []);
    this.previouslySponsored = this.loadJSON(SPONSORED_FILE, []);
    this.state = this.loadJSON(STATE_FILE, {
      currentSpotlight: null,
      nextSpotlight: null,
    });
  }

  loadJSON(filePath, defaultValue) {
    try {
      if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      }
    } catch (error) {
      console.error(`Error loading ${filePath}:`, error.message);
    }
    return defaultValue;
  }

  saveRegistrations() {
    fs.writeFileSync(REGISTRATIONS_FILE, JSON.stringify(this.registrations, null, 2));
  }

  savePreviouslySponsored() {
    fs.writeFileSync(SPONSORED_FILE, JSON.stringify(this.previouslySponsored, null, 2));
  }

  saveState() {
    fs.writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2));
  }

  // Register a streamer for sponsorship
  // details: { day, time, description } - participation details they specify
  register(username, userChannelId, details) {
    const existing = this.registrations.find(
      (r) => r.username.toLowerCase() === username.toLowerCase()
    );

    if (existing) {
      return { alreadyRegistered: true, registration: existing };
    }

    const registration = {
      username,
      userChannelId,
      details,
      registeredAt: new Date().toISOString(),
    };

    this.registrations.push(registration);
    this.saveRegistrations();
    return { updated: false, registration };
  }

  // Ensure a user is registered (auto-register if not)
  ensureRegistered(username, userChannelId) {
    const existing = this.registrations.find(
      (r) => r.username.toLowerCase() === username.toLowerCase()
    );
    if (!existing) {
      this.registrations.push({
        username,
        userChannelId: userChannelId || null,
        details: null,
        registeredAt: new Date().toISOString(),
      });
      this.saveRegistrations();
    }
  }

  // Unregister a streamer
  unregister(username) {
    const index = this.registrations.findIndex(
      (r) => r.username.toLowerCase() === username.toLowerCase()
    );

    if (index === -1) {
      return false;
    }

    this.registrations.splice(index, 1);
    this.saveRegistrations();
    return true;
  }

  // Update a registered streamer's event time/details
  changeTime(username, details) {
    const registration = this.registrations.find(
      (r) => r.username.toLowerCase() === username.toLowerCase()
    );

    if (!registration) {
      return null;
    }

    registration.details = { ...registration.details, ...details };
    // dayOfWeek and date are mutually exclusive — clear the other when one is set
    if (details.dayOfWeek) registration.details.date = null;
    if (details.date) registration.details.dayOfWeek = null;
    registration.updatedAt = new Date().toISOString();
    this.saveRegistrations();
    return registration;
  }

  // Get list of all registered streamers
  getRegistrations() {
    return this.registrations;
  }

  // Get eligible streamers (registered but not yet sponsored, unless list was reset)
  getEligible() {
    const sponsoredUsernames = this.previouslySponsored.map((s) => s.username.toLowerCase());
    return this.registrations.filter(
      (r) => !sponsoredUsernames.includes(r.username.toLowerCase())
    );
  }

  // Pick a random streamer for this week's sponsorship
  selectStreamer() {
    let eligible = this.getEligible();

    // If all registered streamers have been sponsored, reset the sponsored list
    if (eligible.length === 0 && this.registrations.length > 0) {
      console.log('All registered streamers have been sponsored - resetting sponsored list');
      this.previouslySponsored = [];
      this.savePreviouslySponsored();
      eligible = [...this.registrations];
    }

    if (eligible.length === 0) {
      return null;
    }

    const selected = eligible[Math.floor(Math.random() * eligible.length)];

    // Move current spotlight to "next" history and set new current
    const sponsorRecord = {
      username: selected.username,
      userChannelId: selected.userChannelId,
      details: selected.details,
      selectedAt: new Date().toISOString(),
    };

    // Add to sponsored list
    this.previouslySponsored.push(sponsorRecord);
    this.savePreviouslySponsored();

    // Shift: current becomes previous, selected becomes current
    this.state.currentSpotlight = sponsorRecord;
    this.state.nextSpotlight = null;
    this.saveState();

    return sponsorRecord;
  }

  // Pre-select next week's streamer so !spotlight can show both current and next
  selectNextStreamer() {
    // Build eligible list excluding current spotlight too
    const sponsoredUsernames = this.previouslySponsored.map((s) => s.username.toLowerCase());
    let eligible = this.registrations.filter(
      (r) => !sponsoredUsernames.includes(r.username.toLowerCase())
    );

    // If no one is eligible, reset would happen on next full selection
    if (eligible.length === 0 && this.registrations.length > 0) {
      // Preview a reset scenario - pick from full list excluding current
      const currentUsername = this.state.currentSpotlight?.username?.toLowerCase();
      eligible = this.registrations.filter(
        (r) => r.username.toLowerCase() !== currentUsername
      );
    }

    if (eligible.length === 0) {
      this.state.nextSpotlight = null;
      this.saveState();
      return null;
    }

    const selected = eligible[Math.floor(Math.random() * eligible.length)];

    const nextRecord = {
      username: selected.username,
      userChannelId: selected.userChannelId,
      details: selected.details,
      preSelectedAt: new Date().toISOString(),
    };

    this.state.nextSpotlight = nextRecord;
    this.saveState();

    return nextRecord;
  }

  // Promote the pre-selected next streamer to current, then pre-select a new next
  promoteNext() {
    if (!this.state.nextSpotlight) {
      // No pre-selected next, do a fresh selection
      return this.selectStreamer();
    }

    const promoted = this.state.nextSpotlight;
    promoted.selectedAt = new Date().toISOString();

    // Add to sponsored list
    this.previouslySponsored.push(promoted);
    this.savePreviouslySponsored();

    this.state.currentSpotlight = promoted;
    this.state.nextSpotlight = null;
    this.saveState();

    // Pre-select the next one
    this.selectNextStreamer();

    return promoted;
  }

  // Manually set a specific registered streamer as the current spotlight
  setSpotlight(username) {
    const registration = this.registrations.find(
      (r) => r.username.toLowerCase() === username.toLowerCase()
    );

    if (!registration) {
      return null;
    }

    const sponsorRecord = {
      username: registration.username,
      userChannelId: registration.userChannelId,
      details: registration.details,
      selectedAt: new Date().toISOString(),
    };

    // Add to previously sponsored if not already there for this selection
    const alreadySponsored = this.previouslySponsored.some(
      (s) => s.username.toLowerCase() === username.toLowerCase() && s.selectedAt === sponsorRecord.selectedAt
    );
    if (!alreadySponsored) {
      this.previouslySponsored.push(sponsorRecord);
      this.savePreviouslySponsored();
    }

    this.state.currentSpotlight = sponsorRecord;
    this.saveState();

    return sponsorRecord;
  }

  // Manually set a specific registered streamer as next week's spotlight
  setNextSpotlight(username) {
    const registration = this.registrations.find(
      (r) => r.username.toLowerCase() === username.toLowerCase()
    );

    if (!registration) {
      return null;
    }

    const nextRecord = {
      username: registration.username,
      userChannelId: registration.userChannelId,
      details: registration.details,
      preSelectedAt: new Date().toISOString(),
    };

    this.state.nextSpotlight = nextRecord;
    this.saveState();

    return nextRecord;
  }

  // Remove the current or next spotlight without replacing them
  removeSpotlight(slot) {
    const key = slot === 'current' ? 'currentSpotlight' : 'nextSpotlight';
    const removed = this.state[key];
    if (!removed) return null;

    // Remove from previously sponsored so they remain eligible
    if (slot === 'current') {
      this.previouslySponsored = this.previouslySponsored.filter(
        (s) => s.username.toLowerCase() !== removed.username.toLowerCase() || s.selectedAt !== removed.selectedAt
      );
      this.savePreviouslySponsored();
    }

    this.state[key] = null;
    this.saveState();
    return removed;
  }

  // Look up the latest details from registrations for a spotlight record
  withLatestDetails(spotlightRecord) {
    if (!spotlightRecord) return null;
    const registration = this.registrations.find(
      (r) => r.username.toLowerCase() === spotlightRecord.username.toLowerCase()
    );
    if (registration) {
      return { ...spotlightRecord, details: registration.details };
    }
    return spotlightRecord;
  }

  getCurrentSpotlight() {
    return this.withLatestDetails(this.state.currentSpotlight);
  }

  getNextSpotlight() {
    return this.withLatestDetails(this.state.nextSpotlight);
  }

  getPreviouslySponsored() {
    return this.previouslySponsored;
  }

  // Format details for display.
  // selectionDate: optional reference date for resolving day-of-week to a concrete date
  formatDetails(details, selectionDate) {
    if (!details) return 'TBD — use !changeevent to set details';
    const parts = [];
    if (details.date) {
      parts.push(`Date: ${details.date}`);
    } else if (details.dayOfWeek) {
      const { resolveDayOfWeek } = require('./parseDateTime');
      const resolved = resolveDayOfWeek(details.dayOfWeek, selectionDate || new Date());
      parts.push(`Date: ${resolved}`);
    }
    if (details.time) parts.push(`Time: ${details.time}`);
    if (details.description) parts.push(details.description);
    return parts.join(' | ') || 'TBD — use !changeevent to set details';
  }
}

module.exports = SponsorshipManager;
