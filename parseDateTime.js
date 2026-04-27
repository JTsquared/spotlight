const DAYS_OF_WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_ABBREVS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTH_ABBREVS = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];

// Parse a time string into { hours, minutes } (24h) or null
function parseTime(str) {
  if (!str) return null;
  const s = str.trim().toLowerCase();

  // "8pm", "8am", "11pm", "8:30pm", "8:30am", "12pm"
  const ampm = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (ampm) {
    let hours = parseInt(ampm[1]);
    const minutes = ampm[2] ? parseInt(ampm[2]) : 0;
    const period = ampm[3];
    if (hours < 1 || hours > 12 || minutes > 59) return null;
    if (period === 'am' && hours === 12) hours = 0;
    if (period === 'pm' && hours !== 12) hours += 12;
    return { hours, minutes };
  }

  // "20:00", "8:30", "13:45"
  const mil = s.match(/^(\d{1,2}):(\d{2})$/);
  if (mil) {
    const hours = parseInt(mil[1]);
    const minutes = parseInt(mil[2]);
    if (hours > 23 || minutes > 59) return null;
    return { hours, minutes };
  }

  return null;
}

// Format a parsed time object into a display string like "8 PM" or "3:30 PM"
function formatTime(timeObj) {
  const displayHour = timeObj.hours % 12 || 12;
  const displayPeriod = timeObj.hours < 12 ? 'AM' : 'PM';
  const displayMinutes = timeObj.minutes > 0 ? `:${timeObj.minutes.toString().padStart(2, '0')}` : '';
  return `${displayHour}${displayMinutes} ${displayPeriod}`;
}

// Capitalize first letter
function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Parse date/time from a user's args string.
//
// Returns on success:
//   { date, time, remaining }
//   - date: either a specific date string ("May 10") or null if day-of-week
//   - dayOfWeek: the day name ("Saturday") if a day-of-week was given, otherwise null
//   - time: formatted time string ("8 PM")
//   - remaining: leftover text (description), or null
//
// Returns on failure:
//   { error: "reason" }
//
function parseDateTime(argsString) {
  if (!argsString || !argsString.trim()) {
    return { error: 'No date/time provided.' };
  }

  const tokens = argsString.trim().split(/\s+/);
  let dateResult = null;
  let tokensConsumed = 0;

  const first = tokens[0].toLowerCase();

  // Handle "next" prefix — treat same as bare day name
  const isNext = first === 'next';
  const dateToken = isNext ? (tokens[1] || '').toLowerCase() : first;
  if (isNext && !tokens[1]) {
    return { error: 'Expected a day after "next" (e.g., "next Saturday").' };
  }

  // Try day of week — store as-is, don't resolve to a specific date
  let dowIndex = DAYS_OF_WEEK.indexOf(dateToken);
  if (dowIndex === -1) dowIndex = DAY_ABBREVS.indexOf(dateToken);

  if (dowIndex !== -1) {
    dateResult = {
      dayOfWeek: capitalize(DAYS_OF_WEEK[dowIndex]),
      date: null,
    };
    tokensConsumed = isNext ? 2 : 1;
  }

  // Try "Month Day" (e.g., "May 10", "January 3")
  if (!dateResult) {
    let monthIndex = MONTHS.indexOf(first);
    if (monthIndex === -1) monthIndex = MONTH_ABBREVS.indexOf(first);

    if (monthIndex !== -1 && tokens.length >= 2) {
      const dayNum = parseInt(tokens[1]);
      if (dayNum >= 1 && dayNum <= 31) {
        const now = new Date();
        let year = now.getFullYear();
        const candidate = new Date(year, monthIndex, dayNum);
        if (candidate < now) {
          year++;
          candidate.setFullYear(year);
        }
        if (candidate.getMonth() !== monthIndex) {
          return { error: `Invalid date: ${capitalize(MONTHS[monthIndex])} ${dayNum} doesn't exist.` };
        }
        dateResult = {
          dayOfWeek: null,
          date: `${capitalize(MONTHS[monthIndex])} ${dayNum}`,
        };
        tokensConsumed = 2;
      }
    }
  }

  // Try numeric date: "5/10", "05/10", "5-10", "2026-05-10", "05/10/2026"
  if (!dateResult) {
    // MM/DD/YYYY or MM-DD-YYYY
    const longNumeric = first.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
    if (longNumeric) {
      const month = parseInt(longNumeric[1]) - 1;
      const day = parseInt(longNumeric[2]);
      const year = parseInt(longNumeric[3]);
      const candidate = new Date(year, month, day);
      if (candidate.getMonth() !== month || candidate.getDate() !== day) {
        return { error: `Invalid date: ${first} doesn't exist.` };
      }
      if (candidate < new Date(new Date().toDateString())) {
        return { error: `Date ${first} is in the past.` };
      }
      dateResult = {
        dayOfWeek: null,
        date: `${capitalize(MONTHS[month])} ${day}`,
      };
      tokensConsumed = 1;
    }

    // YYYY-MM-DD
    if (!dateResult) {
      const iso = first.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (iso) {
        const year = parseInt(iso[1]);
        const month = parseInt(iso[2]) - 1;
        const day = parseInt(iso[3]);
        const candidate = new Date(year, month, day);
        if (candidate.getMonth() !== month || candidate.getDate() !== day) {
          return { error: `Invalid date: ${first} doesn't exist.` };
        }
        if (candidate < new Date(new Date().toDateString())) {
          return { error: `Date ${first} is in the past.` };
        }
        dateResult = {
          dayOfWeek: null,
          date: `${capitalize(MONTHS[month])} ${day}`,
        };
        tokensConsumed = 1;
      }
    }

    // MM/DD or MM-DD (short numeric)
    if (!dateResult) {
      const shortNumeric = first.match(/^(\d{1,2})[/\-](\d{1,2})$/);
      if (shortNumeric) {
        const month = parseInt(shortNumeric[1]) - 1;
        const day = parseInt(shortNumeric[2]);
        if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
          const now = new Date();
          let year = now.getFullYear();
          const candidate = new Date(year, month, day);
          if (candidate.getMonth() !== month || candidate.getDate() !== day) {
            return { error: `Invalid date: ${first} doesn't exist.` };
          }
          if (candidate < new Date(now.toDateString())) {
            year++;
            candidate.setFullYear(year);
          }
          dateResult = {
            dayOfWeek: null,
            date: `${capitalize(MONTHS[month])} ${day}`,
          };
          tokensConsumed = 1;
        }
      }
    }
  }

  if (!dateResult) {
    return { error: `Could not parse date from "${tokens[0]}". Try a day of the week (Saturday), a date (May 10, 5/10), or an ISO date (2026-05-10).` };
  }

  // Now parse time from the next token
  const timeToken = tokens[tokensConsumed];
  if (!timeToken) {
    return { error: 'Missing time. Please include a time like 8pm, 3:30pm, or 20:00.' };
  }

  const timeResult = parseTime(timeToken);
  if (!timeResult) {
    return { error: `Could not parse time from "${timeToken}". Try formats like 8pm, 3:30pm, or 20:00.` };
  }

  tokensConsumed++;

  const timeLabel = formatTime(timeResult);
  const remaining = tokens.slice(tokensConsumed).join(' ') || null;

  return {
    dayOfWeek: dateResult.dayOfWeek,
    date: dateResult.date,
    time: timeLabel,
    remaining,
  };
}

// Resolve a dayOfWeek to a concrete date relative to a given reference date.
// Used when displaying the spotlight to show the actual upcoming date.
// referenceDate: the Date of the selection (e.g., the Monday they were picked)
// dayOfWeek: "Saturday", "Sunday", etc.
// Returns a string like "Saturday 5/10"
function resolveDayOfWeek(dayOfWeek, referenceDate) {
  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const targetDow = DAYS_OF_WEEK.indexOf(dayOfWeek.toLowerCase());
  if (targetDow === -1) return dayOfWeek;

  const refDow = ref.getDay();
  let daysUntil = targetDow - refDow;
  if (daysUntil <= 0) daysUntil += 7;

  const target = new Date(ref);
  target.setDate(target.getDate() + daysUntil);

  return `${capitalize(DAYS_OF_WEEK[targetDow])} ${target.getMonth() + 1}/${target.getDate()}`;
}

module.exports = parseDateTime;
module.exports.resolveDayOfWeek = resolveDayOfWeek;
