import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

import {
  buildGoogleCalendarUrl,
  formatGoogleCalendarDate,
} from "./calendar.ts";

const baseEvent = {
  title: "SESC Tech Talk",
  description: "Join us for an interactive engineering session.",
  type: "onsite",
  start_at: "2026-05-10T10:00:00+05:30",
  end_at: "2026-05-10T12:00:00+05:30",
  location: "SLIIT Main Auditorium",
  meeting_url: null,
};

test("T01 — Standard UTC timestamp formats to compact UTC", () => {
  assert.equal(
    formatGoogleCalendarDate("2026-05-10T04:30:00Z"),
    "20260510T043000Z",
  );
});

test("T02 — Sri Lanka timezone timestamp converts accurately to UTC", () => {
  assert.equal(
    formatGoogleCalendarDate("2026-05-10T10:00:00+05:30"),
    "20260510T043000Z",
  );
});

test("T03 — Early-morning Sri Lanka time crosses UTC date boundary", () => {
  assert.equal(
    formatGoogleCalendarDate("2026-05-10T01:00:00+05:30"),
    "20260509T193000Z",
  );
});

test("T04 — Equivalent instants across offsets produce identical output", () => {
  const representations = [
    "2026-05-10T04:30:00Z",
    "2026-05-10T04:30:00.000Z",
    "2026-05-10T10:00:00+05:30",
    "2026-05-10T10:00:00+0530",
    "2026-05-09T21:30:00-07:00",
    "2026-05-10 04:30:00+00",
    "2026-05-10T04:30:00.123456+00:00",
  ];

  for (const timestamp of representations) {
    assert.equal(formatGoogleCalendarDate(timestamp), "20260510T043000Z");
  }
});

test("T05 — Invalid or timezone-less start timestamp returns null", () => {
  const invalidStarts = [
    "not-a-date",
    "",
    "   ",
    null,
    undefined,
    "2026-05-10T10:00:00",
    "2026-05-10",
    "2026-02-30T10:00:00Z",
    "2026-05-10T25:00:00Z",
    "2026-05-10T10:00:00+25:00",
  ];

  for (const start_at of invalidStarts) {
    assert.equal(formatGoogleCalendarDate(start_at), null);
    assert.equal(buildGoogleCalendarUrl({ ...baseEvent, start_at }), null);
  }
});

test("T06 — Null or missing end timestamp returns null without inventing duration", () => {
  assert.equal(buildGoogleCalendarUrl({ ...baseEvent, end_at: null }), null);
  assert.equal(
    buildGoogleCalendarUrl({ ...baseEvent, end_at: undefined }),
    null,
  );
});

test("T07 — Invalid or timezone-less end timestamp returns null", () => {
  const invalidEnds = [
    "invalid-end",
    "",
    "2026-05-10T12:00:00",
    "2026-02-29T12:00:00Z",
  ];

  for (const end_at of invalidEnds) {
    assert.equal(buildGoogleCalendarUrl({ ...baseEvent, end_at }), null);
  }
});

test("T08 — End time before or equal to start time returns null", () => {
  // Earlier than start
  assert.equal(
    buildGoogleCalendarUrl({
      ...baseEvent,
      start_at: "2026-05-10T10:00:00+05:30",
      end_at: "2026-05-10T09:00:00+05:30",
    }),
    null,
  );

  // Equal to start (exact same string)
  assert.equal(
    buildGoogleCalendarUrl({
      ...baseEvent,
      start_at: "2026-05-10T10:00:00+05:30",
      end_at: "2026-05-10T10:00:00+05:30",
    }),
    null,
  );

  // Equal instant expressed in a different offset
  assert.equal(
    buildGoogleCalendarUrl({
      ...baseEvent,
      start_at: "2026-05-10T10:00:00+05:30",
      end_at: "2026-05-10T04:30:00Z",
    }),
    null,
  );

  // Sub-second difference that collapses after removing milliseconds
  assert.equal(
    buildGoogleCalendarUrl({
      ...baseEvent,
      start_at: "2026-05-10T04:30:00.000Z",
      end_at: "2026-05-10T04:30:00.500Z",
    }),
    null,
  );
});

test("T09 — Uses fixed Google Calendar origin, path, and TEMPLATE action", () => {
  const url = buildGoogleCalendarUrl({
    ...baseEvent,
    title: "https://evil.example/redirect",
    location: "//evil.example/location",
  });

  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://calendar.google.com");
  assert.equal(parsed.pathname, "/calendar/render");
  assert.equal(parsed.searchParams.get("action"), "TEMPLATE");
});

test("T10 — Includes expected title, description, and location parameters", () => {
  const url = buildGoogleCalendarUrl(baseEvent);
  assert.ok(url);

  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("text"), baseEvent.title);
  assert.equal(parsed.searchParams.get("details"), baseEvent.description);
  assert.equal(parsed.searchParams.get("location"), baseEvent.location);
});

test("T11 — Properly URL-encodes special characters without double encoding", () => {
  const specialTitle = 'AI & Cyber Security #1 + Workshop? "Live"';
  const specialDescription = "Topics: C++ & Web? #2026 + Q&A 'Session'";
  const specialLocation = "Hall A & B #2 + Wing?";

  const url = buildGoogleCalendarUrl({
    ...baseEvent,
    title: specialTitle,
    description: specialDescription,
    location: specialLocation,
  });

  assert.ok(url);
  assert.equal(url.includes("#"), false);
  assert.equal(url.includes("%2526"), false);

  const parsed = new URL(url);
  assert.equal(parsed.hash, "");
  assert.equal(parsed.searchParams.get("text"), specialTitle);
  assert.equal(parsed.searchParams.get("details"), specialDescription);
  assert.equal(parsed.searchParams.get("location"), specialLocation);
});

test("T12 — Preserves Tamil, Sinhala, and emoji characters", () => {
  const multilingualEvent = {
    ...baseEvent,
    title: "SESC 🚀 මෘදුකාංග වැඩමුළුව | மென்பொருள் பட்டறை",
    description: "සියලුම සිසුන් සඳහා 📅 அனைவரும் வரவேற்கப்படுகிறார்கள் 🎓",
    location: "SLIIT මාලබේ / மாலபே 🏫",
  };

  const url = buildGoogleCalendarUrl(multilingualEvent);
  assert.ok(url);

  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("text"), multilingualEvent.title);
  assert.equal(
    parsed.searchParams.get("details"),
    multilingualEvent.description,
  );
  assert.equal(
    parsed.searchParams.get("location"),
    multilingualEvent.location,
  );
});

test("T13 — Preserves full multiline descriptions without truncation", () => {
  const multilineDescription = [
    "Agenda:",
    "1. Opening keynote & introductions",
    "2. Hands-on lab (bring your laptop)",
    "",
    "Notes:",
    "- Doors open 15 minutes early.",
    "- Refreshments provided.",
  ].join("\n");

  const url = buildGoogleCalendarUrl({
    ...baseEvent,
    description: multilineDescription,
  });

  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("details"), multilineDescription);
});

test("T14 — Omits location parameter when missing or blank", () => {
  for (const location of [null, undefined, "", "   "]) {
    const url = buildGoogleCalendarUrl({ ...baseEvent, location });
    assert.ok(url);
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.has("location"), false);
  }
});

test("T15 — Virtual event location respects meeting_url visibility rules", () => {
  const meetingUrl = "https://meet.google.com/abc-defg-hij";

  // Exposed virtual meeting URL is included
  const visibleVirtualUrl = buildGoogleCalendarUrl({
    ...baseEvent,
    type: "virtual",
    location: null,
    meeting_url: meetingUrl,
    includeMeetingUrl: true,
  });
  assert.ok(visibleVirtualUrl);
  assert.equal(
    new URL(visibleVirtualUrl).searchParams.get("location"),
    meetingUrl,
  );

  // Restricted virtual meeting URL is NOT disclosed when not explicitly allowed
  const restrictedVirtualUrl = buildGoogleCalendarUrl({
    ...baseEvent,
    type: "virtual",
    location: null,
    meeting_url: meetingUrl,
    includeMeetingUrl: false,
  });
  assert.ok(restrictedVirtualUrl);
  assert.equal(
    new URL(restrictedVirtualUrl).searchParams.has("location"),
    false,
  );

  // Default behavior (omitted includeMeetingUrl) does not disclose meeting_url
  const defaultVirtualUrl = buildGoogleCalendarUrl({
    ...baseEvent,
    type: "virtual",
    location: "Zoom Webinar",
    meeting_url: meetingUrl,
  });
  assert.ok(defaultVirtualUrl);
  assert.equal(
    new URL(defaultVirtualUrl).searchParams.get("location"),
    "Zoom Webinar",
  );

  // Physical events never disclose meeting_url even if includeMeetingUrl is true
  const physicalWithMeetingUrl = buildGoogleCalendarUrl({
    ...baseEvent,
    type: "onsite",
    location: null,
    meeting_url: meetingUrl,
    includeMeetingUrl: true,
  });
  assert.ok(physicalWithMeetingUrl);
  assert.equal(
    new URL(physicalWithMeetingUrl).searchParams.has("location"),
    false,
  );
});

test("T16 — Formats start/end dates parameter accurately", () => {
  const url = buildGoogleCalendarUrl({
    ...baseEvent,
    start_at: "2026-05-10T01:00:00+05:30",
    end_at: "2026-05-10T10:00:00+05:30",
  });

  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(
    parsed.searchParams.get("dates"),
    "20260509T193000Z/20260510T043000Z",
  );
});

test("T17 — Sets ctz parameter to Asia/Colombo", () => {
  const url = buildGoogleCalendarUrl(baseEvent);
  assert.ok(url);

  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("ctz"), "Asia/Colombo");
});

test("T18 — Produces identical output under different host TZ configurations", () => {
  const calendarModuleUrl = new URL("./calendar.ts", import.meta.url).href;
  const script = `
    import { buildGoogleCalendarUrl, formatGoogleCalendarDate } from ${JSON.stringify(calendarModuleUrl)};
    const output = {
      tzOffset: new Date(2026, 4, 10, 10, 0).getTimezoneOffset(),
      formattedBoundary: formatGoogleCalendarDate("2026-05-10T01:00:00+05:30"),
      timezoneLess: formatGoogleCalendarDate("2026-05-10T10:00:00"),
      calendarUrl: buildGoogleCalendarUrl({
        title: "AI & Cyber Security #1 + Workshop?",
        description: "Line 1\\nLine 2",
        type: "onsite",
        start_at: "2026-05-10T10:00:00+05:30",
        end_at: "2026-05-10T12:00:00+05:30",
        location: "SLIIT Main Auditorium",
        meeting_url: null,
      }),
    };
    process.stdout.write(JSON.stringify(output));
  `;

  const timezones = ["UTC", "Asia/Colombo", "America/New_York", "Pacific/Auckland"];
  const results = timezones.map((tz) => {
    const raw = execFileSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      {
        env: { ...process.env, TZ: tz },
        encoding: "utf8",
      },
    );
    return { tz, ...JSON.parse(raw) };
  });

  // Verify the host timezone actually varied across subprocess runs
  const distinctOffsets = new Set(results.map((r) => r.tzOffset));
  assert.ok(
    distinctOffsets.size >= 3,
    `Expected distinct host TZ offsets, got ${[...distinctOffsets].join(", ")}`,
  );

  for (const result of results) {
    assert.equal(result.formattedBoundary, "20260509T193000Z");
    assert.equal(result.timezoneLess, null);
    assert.equal(result.calendarUrl, results[0].calendarUrl);
  }
});

test("Defensive edges — blank title returns null, blank description omits details, industry_visit uses location", () => {
  assert.equal(buildGoogleCalendarUrl({ ...baseEvent, title: "   " }), null);

  const withoutDescription = buildGoogleCalendarUrl({
    ...baseEvent,
    description: "   ",
    type: "industry_visit",
    location: "WSO2 Colombo",
  });
  assert.ok(withoutDescription);
  const parsed = new URL(withoutDescription);
  assert.equal(parsed.searchParams.has("details"), false);
  assert.equal(parsed.searchParams.get("location"), "WSO2 Colombo");
});
