import { test } from "node:test";
import { strict as assert } from "node:assert";
import { madridToUtc, madridInput, utcApiTimestamp, normalizeBookingTimes, isBookingEndpoint, shiftCalendarPeriod, classEndsByMadridCutoff, isNavigablePeriod, isDateBefore, isCurrentWeek, isCurrentMonth, isCurrentYear, mondayStart } from "../src/services/madridTime.ts";

test("booking requests and query-string endpoints receive UTC normalization", () => {
  assert.equal(isBookingEndpoint('/admin/booking-requests'), true);
  assert.equal(isBookingEndpoint('/classes?historical=true'), true);
  assert.equal(isBookingEndpoint('/admin/users'), false);
});

test("month and year navigation clamps the day instead of skipping a period", () => {
  const january = shiftCalendarPeriod(new Date(2026, 0, 31, 12), 'month', 1);
  assert.deepEqual([january.getFullYear(), january.getMonth(), january.getDate()], [2026, 1, 28]);
  const leap = shiftCalendarPeriod(new Date(2024, 1, 29, 12), 'year', 1);
  assert.deepEqual([leap.getFullYear(), leap.getMonth(), leap.getDate()], [2025, 1, 28]);
});
test("Madrid winter and summer convert independently of browser zone", () => {
  assert.equal(madridToUtc("2026-01-15T10:30"), "2026-01-15T09:30:00.000Z");
  assert.equal(madridToUtc("2026-07-15T10:30"), "2026-07-15T08:30:00.000Z");
  assert.equal(madridInput("2026-01-15T23:30:00Z"), "2026-01-16T00:30");
});
test("rejects nonexistent and ambiguous Madrid times", () => {
  assert.throws(() => madridToUtc("2026-03-29T02:30"), /no existe/);
  assert.throws(() => madridToUtc("2026-10-25T02:30"), /ambigua/);
});

test("public booking without timezone still blocks the correct Madrid slot", () => {
  const [booking] = normalizeBookingTimes([{ starts_at: '2026-07-15T08:30:00', ends_at: '2026-07-15T09:30:00' }]);
  const start = new Date(madridToUtc('2026-07-15T10:30'));
  const end = new Date(start.getTime() + 3600000);
  assert.ok(new Date(booking!.starts_at) < end && new Date(booking!.ends_at) > start);
});

test("backend naive UTC timestamps are never interpreted as browser local time", () => {
  assert.equal(utcApiTimestamp("2026-01-15T09:30:00"), "2026-01-15T09:30:00Z");
  assert.equal(utcApiTimestamp("2026-01-15T09:30:00+00:00"), "2026-01-15T09:30:00+00:00");
});

// Direct coverage of the Madrid 22:00 cutoff used by both createAdminClass and saveCalendarClass
// (editing a class already asserted this rejection through the form; the admin "create" form filters
// its end-time options so it never reaches the rejection branch through the UI, so the pure function
// is exercised directly here with the same start/duration shape the admin create form computes).
test("a class ending exactly at 22:00 Madrid time passes the cutoff", () => {
  const starts = new Date(madridToUtc("2026-01-15T21:30"));
  assert.equal(classEndsByMadridCutoff(starts, 1), true); // 21:30 + 30min = 22:00
});
test("a class ending after 22:00 Madrid time on the same day fails the cutoff", () => {
  const starts = new Date(madridToUtc("2026-01-15T21:30"));
  assert.equal(classEndsByMadridCutoff(starts, 2), false); // 21:30 + 1h = 22:30
  assert.equal(classEndsByMadridCutoff(starts, 4), false); // 21:30 + 2h = 23:30
});
test("a class ending on the following Madrid calendar day fails the cutoff", () => {
  const starts = new Date(madridToUtc("2026-01-15T23:30"));
  assert.equal(classEndsByMadridCutoff(starts, 2), false); // 23:30 + 1h -> 00:30 next day
});

// Student navigation limits: weeks, months, years
test("student week navigation is restricted to current week and later (2026-12-04 viernes, minDate=2026-11-30)", () => {
  const minDate = new Date(2026, 10, 30); // Monday 2026-11-30 (minDate for Friday 2026-12-04)
  const currentWeek = new Date(2026, 10, 30); // Monday of same week
  const prevWeek = new Date(2026, 10, 23); // Monday of previous week
  const nextWeek = new Date(2026, 11, 7); // Monday of next week (December)
  
  assert.equal(isNavigablePeriod(currentWeek, minDate, 'week'), true);
  assert.equal(isNavigablePeriod(prevWeek, minDate, 'week'), false);
  assert.equal(isNavigablePeriod(nextWeek, minDate, 'week'), true);
});

test("student month navigation is restricted to current month and later (2026-12-04 viernes, today month=December)", () => {
  const minDate = new Date(2026, 10, 30); // Monday 2026-11-30 (for Friday 2026-12-04)
  const todayDate = new Date(2026, 11, 4); // December (hoy = viernes 2026-12-04)
  
  const currentMonth = new Date(2026, 11, 1); // December
  const prevMonth = new Date(2026, 10, 1); // November
  const nextMonth = new Date(2027, 0, 1);  // January
  
  assert.equal(isNavigablePeriod(currentMonth, minDate, 'month', todayDate), true);
  assert.equal(isNavigablePeriod(prevMonth, minDate, 'month', todayDate), false);
  assert.equal(isNavigablePeriod(nextMonth, minDate, 'month', todayDate), true);
});

test("student year navigation is restricted to current year and later (2026-12-04, year=2026)", () => {
  const minDate = new Date(2026, 10, 30); // 2026-11-30
  const todayDate = new Date(2026, 11, 4); // 2026-12-04
  
  const currentYear = new Date(2026, 0, 1); // 2026
  const prevYear = new Date(2025, 0, 1);   // 2025
  const nextYear = new Date(2027, 0, 1);   // 2027
  
  assert.equal(isNavigablePeriod(currentYear, minDate, 'year', todayDate), true);
  assert.equal(isNavigablePeriod(prevYear, minDate, 'year', todayDate), false);
  assert.equal(isNavigablePeriod(nextYear, minDate, 'year', todayDate), true);
});

test("isDateBefore correctly compares calendar dates (minDate=2026-11-30)", () => {
  const minDate = new Date(2026, 10, 30); // 2026-11-30
  const beforeMin = new Date(2026, 10, 29); // 2026-11-29
  const onMin = new Date(2026, 10, 30);     // 2026-11-30
  const afterMin = new Date(2026, 11, 1);   // 2026-12-01
  
  assert.equal(isDateBefore(beforeMin, minDate), true);
  assert.equal(isDateBefore(onMin, minDate), false);
  assert.equal(isDateBefore(afterMin, minDate), false);
});

test("isCurrentWeek detects when cursor is in the same week as minDate (2026-11-30 Monday)", () => {
  const minDate = new Date(2026, 10, 30); // Monday 2026-11-30
  const thursday = new Date(2026, 11, 3); // Thursday of same week (2026-12-03)
  const nextMonday = new Date(2026, 11, 7); // Monday of next week
  
  assert.equal(isCurrentWeek(minDate, minDate), true);
  assert.equal(isCurrentWeek(thursday, minDate), true);
  assert.equal(isCurrentWeek(nextMonday, minDate), false);
});

test("isCurrentMonth detects when cursor is in the same month as todayDate (not minDate)", () => {
  const minDate = new Date(2026, 10, 30); // November (minDate)
  const todayDate = new Date(2026, 11, 4); // December (today)
  const sameMonth = new Date(2026, 11, 1); // December (same as today)
  const prevMonth = new Date(2026, 10, 1); // November (previous month)
  const nextMonth = new Date(2027, 0, 1);  // January (next month)
  
  assert.equal(isCurrentMonth(sameMonth, minDate, todayDate), true);
  assert.equal(isCurrentMonth(prevMonth, minDate, todayDate), false);
  assert.equal(isCurrentMonth(nextMonth, minDate, todayDate), false);
});

test("isCurrentYear detects when cursor is in the same year as todayDate (now with explicit todayDate)", () => {
  const minDate = new Date(2026, 10, 30);  // 2026 (minDate)
  const todayDate = new Date(2026, 11, 4); // 2026 (today)
  const sameYear = new Date(2026, 0, 1);   // 2026
  const prevYear = new Date(2025, 0, 1);   // 2025
  const nextYear = new Date(2027, 0, 1);   // 2027
  
  assert.equal(isCurrentYear(sameYear, minDate, todayDate), true);
  assert.equal(isCurrentYear(prevYear, minDate, todayDate), false);
  assert.equal(isCurrentYear(nextYear, minDate, todayDate), false);
});

test("student cannot navigate back from week Monday when minDate is that same Monday (2026-11-30)", () => {
  const minDate = new Date(2026, 10, 30); // Monday 2026-11-30
  const currentMonday = mondayStart(new Date(2026, 10, 30));
  const prevWeek = shiftCalendarPeriod(currentMonday, 'week', -1);
  
  assert.equal(isCurrentWeek(currentMonday, minDate), true);
  assert.equal(isNavigablePeriod(prevWeek, minDate, 'week'), false);
});

test("student week Monday-Sunday boundary: cannot go to previous week before minDate Monday (2026-11-30)", () => {
  const minDate = new Date(2026, 10, 30); // Monday 2026-11-30
  const sundayBefore = new Date(2026, 10, 29); // Sunday before minDate week
  const prevWeekMonday = new Date(2026, 10, 23); // Previous Monday
  
  assert.equal(isDateBefore(sundayBefore, minDate), true);
  assert.equal(isNavigablePeriod(prevWeekMonday, minDate, 'week'), false);
});

test("student month boundary: cannot navigate to previous month (2026-12-04, today month=December, prev=November)", () => {
  const minDate = new Date(2026, 10, 30); // 2026-11-30
  const todayDate = new Date(2026, 11, 4); // December (hoy)
  const november = new Date(2026, 10, 1); // November
  
  assert.equal(isCurrentMonth(november, minDate, todayDate), false);
  assert.equal(isNavigablePeriod(november, minDate, 'month', todayDate), false);
});

test("year navigation boundary: student cannot go to previous year (2026 to 2025)", () => {
  const minDate = new Date(2026, 10, 30);  // 2026-11-30
  const todayDate = new Date(2026, 11, 4); // 2026-12-04
  const prev2025 = new Date(2025, 0, 1);   // 2025
  
  assert.equal(isCurrentYear(prev2025, minDate, todayDate), false);
  assert.equal(isNavigablePeriod(prev2025, minDate, 'year', todayDate), false);
});

test("year navigation boundary: student can go to next year (2026 to 2027)", () => {
  const minDate = new Date(2026, 10, 30);  // 2026-11-30
  const todayDate = new Date(2026, 11, 4); // 2026-12-04
  const next2027 = new Date(2027, 0, 1);   // 2027
  
  assert.equal(isCurrentYear(next2027, minDate, todayDate), false);
  assert.equal(isNavigablePeriod(next2027, minDate, 'year', todayDate), true);
});

test("year boundary at 2027-01-01 (Monday): minDate=2026-12-28, today month=January", () => {
  const minDate = new Date(2026, 11, 28); // Monday 2026-12-28 (minDate for Monday 2027-01-01)
  const todayDate = new Date(2027, 0, 1); // Friday 2027-01-01 (hoy)
  
  const currentYear = new Date(2027, 0, 1);   // 2027
  const prevYear = new Date(2026, 0, 1);     // 2026
  const december2026 = new Date(2026, 11, 1); // December 2026 (previous month)
  const january2027 = new Date(2027, 0, 1);   // January 2027 (current month)
  
  assert.equal(isCurrentYear(currentYear, minDate, todayDate), true);
  assert.equal(isCurrentYear(prevYear, minDate, todayDate), false);
  assert.equal(isNavigablePeriod(prevYear, minDate, 'year', todayDate), false);
  assert.equal(isCurrentMonth(december2026, minDate, todayDate), false);
  assert.equal(isCurrentMonth(january2027, minDate, todayDate), true);
});
