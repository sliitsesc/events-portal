const GOOGLE_CALENDAR_BASE_URL = "https://calendar.google.com/calendar/render";
const SRI_LANKA_TIMEZONE = "Asia/Colombo";

/**
 * Matches ISO 8601 / PostgreSQL timestamps with an explicit timezone designator
 * (`Z` or a UTC offset such as `+05:30`, `+0530`, or `+00`).
 * Timezone-less strings are rejected so conversion never depends on the host
 * machine's local timezone.
 */
const ISO_TIMESTAMP_WITH_TIMEZONE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:([Zz])|([+-])(\d{2})(?::?(\d{2}))?)$/;

export type CalendarEventType = "onsite" | "virtual" | "industry_visit";

export type CalendarEventInput = {
  title: string;
  description?: string | null;
  type: CalendarEventType;
  start_at: string | null | undefined;
  end_at: string | null | undefined;
  location?: string | null;
  meeting_url?: string | null;
  /**
   * Set to `true` only when the calling UI already exposes `meeting_url` to
   * the current visitor. Defaults to `false` to avoid unintended disclosure.
   */
  includeMeetingUrl?: boolean;
};

function parseTimestampWithTimezone(
  value: string | null | undefined,
): Date | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  const match = ISO_TIMESTAMP_WITH_TIMEZONE_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }

  const [
    ,
    yearStr,
    monthStr,
    dayStr,
    hourStr,
    minuteStr,
    secondStr = "00",
    fractionStr,
    zulu,
    offsetSign,
    offsetHourStr,
    offsetMinuteStr = "00",
  ] = match;

  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  const second = Number(secondStr);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  // Reject impossible calendar dates (e.g. 2026-02-30) that JS Date rolls over.
  const calendarCheck = new Date(0);
  calendarCheck.setUTCFullYear(year, month - 1, day);
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null;
  }

  let normalizedTimezone = "Z";
  if (!zulu) {
    const offsetHour = Number(offsetHourStr);
    const offsetMinute = Number(offsetMinuteStr);
    if (offsetHour > 23 || offsetMinute > 59) {
      return null;
    }
    normalizedTimezone = `${offsetSign}${offsetHourStr}:${offsetMinuteStr}`;
  }

  const fraction = fractionStr
    ? `.${fractionStr.slice(0, 3).padEnd(3, "0")}`
    : "";
  const normalizedIso = `${yearStr}-${monthStr}-${dayStr}T${hourStr}:${minuteStr}:${secondStr}${fraction}${normalizedTimezone}`;

  const parsed = new Date(normalizedIso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

function formatUtcDate(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * Formats an ISO timestamp with an explicit timezone into Google Calendar's
 * compact UTC format (`YYYYMMDDTHHMMSSZ`).
 * Returns `null` for missing, invalid, or timezone-less values.
 */
export function formatGoogleCalendarDate(
  timestamp: string | null | undefined,
): string | null {
  const parsed = parseTimestampWithTimezone(timestamp);
  if (!parsed) {
    return null;
  }

  return formatUtcDate(parsed);
}

function resolveCalendarLocation(event: CalendarEventInput): string | null {
  if (event.type === "virtual") {
    if (event.includeMeetingUrl) {
      const meetingUrl = event.meeting_url?.trim();
      if (meetingUrl) {
        return meetingUrl;
      }
    }

    const location = event.location?.trim();
    return location ? location : null;
  }

  const location = event.location?.trim();
  return location ? location : null;
}

/**
 * Builds a Google Calendar template URL for an event.
 * Returns `null` when required event fields (non-empty title, valid start time,
 * and valid end time strictly after start time) are missing or invalid.
 */
export function buildGoogleCalendarUrl(
  event: CalendarEventInput,
): string | null {
  if (typeof event.title !== "string" || event.title.trim().length === 0) {
    return null;
  }

  const startDate = parseTimestampWithTimezone(event.start_at);
  const endDate = parseTimestampWithTimezone(event.end_at);

  if (!startDate || !endDate || endDate.getTime() <= startDate.getTime()) {
    return null;
  }

  const formattedStart = formatUtcDate(startDate);
  const formattedEnd = formatUtcDate(endDate);

  if (formattedStart === formattedEnd) {
    return null;
  }

  const url = new URL(GOOGLE_CALENDAR_BASE_URL);
  const params = new URLSearchParams();

  params.set("action", "TEMPLATE");
  params.set("text", event.title);

  if (
    typeof event.description === "string" &&
    event.description.trim().length > 0
  ) {
    params.set("details", event.description);
  }

  const resolvedLocation = resolveCalendarLocation(event);
  if (resolvedLocation) {
    params.set("location", resolvedLocation);
  }

  params.set("dates", `${formattedStart}/${formattedEnd}`);
  params.set("ctz", SRI_LANKA_TIMEZONE);

  url.search = params.toString();
  return url.toString();
}
