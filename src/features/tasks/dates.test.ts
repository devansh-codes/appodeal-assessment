import {
  formatLongDate,
  formatWeekdayDate,
  addDaysIso,
  daysUntil,
  describeDueDate,
  formatShortDate,
  fromIsoDate,
  toIsoDate,
} from "./dates";

const TODAY = "2026-12-16"; // Wednesday

describe("local date helpers", () => {
  it("round-trips without UTC drift", () => {
    expect(toIsoDate(fromIsoDate("2026-03-29"))).toBe("2026-03-29");
    expect(toIsoDate(new Date(2026, 0, 1, 23, 59))).toBe("2026-01-01");
  });

  it("adds days across boundaries", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("counts days until a date", () => {
    expect(daysUntil("2026-12-18", TODAY)).toBe(2);
    expect(daysUntil("2026-12-10", TODAY)).toBe(-6);
  });
});

describe("describeDueDate", () => {
  it.each([
    ["2026-12-01", "Overdue · Dec 1", "overdue"],
    ["2026-12-15", "Yesterday", "overdue"],
    [TODAY, "Today", "soon"],
    ["2026-12-17", "Tomorrow", "soon"],
    ["2026-12-18", "Friday", "normal"],
    ["2026-12-25", "Dec 25", "normal"],
    ["2027-01-05", "Jan 5, 2027", "normal"],
  ])("describes %s as %s (%s)", (iso, label, tone) => {
    expect(describeDueDate(iso, TODAY)).toEqual({ label, tone });
  });

  it("formats short dates with the year only when it differs", () => {
    expect(formatShortDate("2026-07-04", TODAY)).toBe("Jul 4");
    expect(formatShortDate("2025-07-04", TODAY)).toBe("Jul 4, 2025");
  });
});

describe("long and weekday formats", () => {
  it("formats a full date for the list header", () => {
    expect(formatLongDate("2026-12-20")).toBe("Sunday, December 20");
  });

  it("formats a compact weekday date, adding the year only when it differs", () => {
    expect(formatWeekdayDate("2026-12-21", "2026-12-20")).toBe("Mon, Dec 21");
    expect(formatWeekdayDate("2027-01-04", "2026-12-20")).toBe("Mon, Jan 4, 2027");
  });
});
