import {
  addDays,
  buildCalendar,
  daysBetween,
  isValidIsoDate,
  isValidTimeZone,
  todayInTimeZone,
  weekdayOf,
} from "./dates.ts";

describe("isValidIsoDate", () => {
  it.each(["2026-12-16", "2028-02-29", "2026-01-01"])("accepts %s", (d) => {
    expect(isValidIsoDate(d)).toBe(true);
  });

  it.each([
    ["impossible day", "2026-02-30"],
    ["non-leap Feb 29", "2027-02-29"],
    ["month 13", "2026-13-01"],
    ["wrong format", "16/12/2026"],
    ["datetime", "2026-12-16T10:00:00Z"],
    ["natural language", "next friday"],
    ["empty", ""],
  ])("rejects %s", (_label, d) => {
    expect(isValidIsoDate(d)).toBe(false);
  });
});

describe("isValidTimeZone", () => {
  it("accepts IANA zones", () => {
    expect(isValidTimeZone("Europe/Kyiv")).toBe(true);
    expect(isValidTimeZone("America/Los_Angeles")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });
  it("rejects garbage", () => {
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("not a zone")).toBe(false);
  });
});

describe("todayInTimeZone", () => {
  // 2026-12-16T23:30:00Z is still the 16th in London, already the 17th in Tokyo
  // and the 16th in Los Angeles.
  const instant = new Date("2026-12-16T23:30:00Z");

  it("resolves the local calendar date per zone", () => {
    expect(todayInTimeZone(instant, "Europe/London")).toBe("2026-12-16");
    expect(todayInTimeZone(instant, "Asia/Tokyo")).toBe("2026-12-17");
    expect(todayInTimeZone(instant, "America/Los_Angeles")).toBe("2026-12-16");
  });
});

describe("date arithmetic", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("is unaffected by DST transitions", () => {
    // US DST ends 2026-11-01; EU DST starts 2026-03-29.
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
  });

  it("computes weekday and day differences", () => {
    expect(weekdayOf("2026-12-16")).toBe("Wednesday");
    expect(daysBetween("2026-12-16", "2026-12-18")).toBe(2);
    expect(daysBetween("2026-12-16", "2026-12-10")).toBe(-6);
  });
});

describe("buildCalendar", () => {
  const calendar = buildCalendar("2026-12-16", 14).split("\n");

  it("lists today plus the next 14 days", () => {
    expect(calendar).toHaveLength(15);
    expect(calendar[0]).toBe("Wed 2026-12-16 (today)");
    expect(calendar[1]).toBe("Thu 2026-12-17 (tomorrow)");
  });

  it("labels this week's and next week's weekdays distinctly", () => {
    expect(calendar).toContain("Fri 2026-12-18 (this Friday)");
    expect(calendar).toContain("Fri 2026-12-25 (next Friday)");
  });
});
