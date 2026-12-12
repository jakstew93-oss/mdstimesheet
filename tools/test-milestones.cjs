'use strict';
const assert = require('assert');
const ms = require('../milestones.js');

// Sample weeks spanning 4 consecutive weeks with weekday, weekend, overnight, holiday,
// early start, 12h+ shift, multi-job day, and 4-timestamp travel splits.
const weeks = {
  '2026-04-12': {
    entries: [
      // 12h raw (04:30 -> 16:30), on-site 07:00 -> 14:30 (7.5h on-site, 4.5h travel = 270m -> Road Warrior!)
      { id: '1', date: '2026-04-06', jobNumber: '1001', vehicleReg: 'AB21 XYZ', startTime: '04:30', timeOnSite: '07:00', timeOffSite: '14:30', endTime: '16:30', food: true },
      { id: '2', date: '2026-04-07', jobNumber: '1001', vehicleReg: 'AB21 XYZ', startTime: '05:30', timeOnSite: '06:00', timeOffSite: '13:00', endTime: '13:30' },
      { id: '3', date: '2026-04-08', jobNumber: '1002', vehicleReg: 'CD22 JKL', startTime: '07:00', endTime: '15:00' },
      { id: '4', date: '2026-04-09', jobNumber: '1003', vehicleReg: 'EF23 MNO', startTime: '07:00', endTime: '15:00' },
      { id: '5', date: '2026-04-10', jobNumber: '1004', vehicleReg: 'AB21 XYZ', startTime: '07:00', endTime: '15:00' },
      { id: '6', date: '2026-04-11', jobNumber: '1005', vehicleReg: 'AB21 XYZ', startTime: '08:00', endTime: '13:00' }, // Sat
    ],
  },
  '2026-04-19': {
    entries: [
      { id: '7', date: '2026-04-13', hol: true },
      // Overnight shift finishing past midnight (06:00)
      { id: '8', date: '2026-04-14', jobNumber: '1006', vehicleReg: 'AB21 XYZ', startTime: '22:00', endTime: '06:00', food: true },
      // Multi-job day (3 jobs on 2026-04-15)
      { id: '8a', date: '2026-04-15', jobNumber: '1010', vehicleReg: 'AB21 XYZ', startTime: '07:00', endTime: '10:00' },
      { id: '8b', date: '2026-04-15', jobNumber: '1011', vehicleReg: 'AB21 XYZ', startTime: '10:30', endTime: '13:30' },
      { id: '8c', date: '2026-04-15', jobNumber: '1012', vehicleReg: 'AB21 XYZ', startTime: '14:00', endTime: '17:00' },
    ],
  },
  '2026-04-26': {
    entries: [
      { id: '9', date: '2026-04-20', jobNumber: '1007', vehicleReg: 'AB21 XYZ', startTime: '07:00', endTime: '15:00' },
    ],
  },
  '2026-05-03': {
    entries: [
      { id: '10', date: '2026-04-27', jobNumber: '1008', vehicleReg: 'AB21 XYZ', startTime: '07:00', endTime: '15:00' },
    ],
  },
};

const all = ms.computeStats(weeks, { timeframe: 'all', now: new Date('2026-05-01T12:00:00') });

assert.strictEqual(all.shiftCount, 12, 'Should count 12 worked shifts');
assert.strictEqual(all.holidayDays, 1, 'Should count 1 holiday day');
assert.strictEqual(all.nightsAway, 2, 'Should count 2 nights away');
assert.strictEqual(all.weekendShifts, 1, 'Should count 1 weekend shift');
assert.strictEqual(all.weekendMins, 300, 'Weekend paid mins should be 300 (5h)');
assert.strictEqual(all.uniqueVans, 3, 'Should count 3 unique vans');
assert.strictEqual(all.topReg.reg, 'AB21 XYZ', 'Top van should be AB21 XYZ');
assert.strictEqual(all.earlyStarts, 1, 'Should count 1 early start at or before 04:30');
assert.strictEqual(all.earliestStart.time, '04:30', 'Earliest start should be 04:30');
assert.strictEqual(all.midnightFinishes, 1, 'Should count 1 past-midnight finish');
assert.strictEqual(all.maxJobsInDay, 3, 'Should detect 3 jobs in a single day');
assert.strictEqual(all.longestShift.mins, 720, 'Longest shift should be 12h (720 mins)');
assert.strictEqual(all.totalTravelMins, 330, 'Total travel mins should be 270 + 60 = 330');
assert.strictEqual(all.totalOnSiteMins, 870, 'Total on-site mins should be 450 + 420 = 870');
assert.strictEqual(all.longestTravelDay.mins, 270, 'Longest travel day should be 270 mins');
assert.strictEqual(all.weeksLogged, 4, 'Should count 4 weeks logged');
assert.strictEqual(all.weeklySeries.length, 4, 'Weekly series should contain 4 weeks');
assert.strictEqual(all.dayOfWeekStats.length, 7, 'Should have 7 day-of-week buckets Mon-Sun');
assert.ok(all.busiestDay && all.busiestDay.day === 'Mon', 'Busiest day should be Mon (11h paid)');
assert.ok(all.avgWeeklyHours > 0, 'Average weekly hours should be positive');
assert.strictEqual(all.bestStreak, 4, 'Best streak should be 4 consecutive weeks');

// Tax year bounds check (UK 6 Apr - 5 Apr)
const ty = ms.ukTaxYearBounds(new Date('2026-04-05T12:00:00'));
assert.strictEqual(ty.start, '2025-04-06');
assert.strictEqual(ty.end, '2026-04-05');
const tyNew = ms.ukTaxYearBounds(new Date('2026-04-06T12:00:00'));
assert.strictEqual(tyNew.start, '2026-04-06');
assert.strictEqual(tyNew.end, '2027-04-05');

// Milestone evaluation (19 total badges, including 2 secret badges)
const badges = ms.evaluateMilestones(all);
assert.strictEqual(badges.length, 19, 'Should evaluate 19 milestones');
const byId = Object.fromEntries(badges.map(b => [b.id, b]));
assert.strictEqual(byId['first-shift'].unlocked, true);
assert.strictEqual(byId['full-week'].unlocked, true);
assert.strictEqual(byId['long-haul'].unlocked, true);
assert.strictEqual(byId['multi-jobber'].unlocked, true);
assert.strictEqual(byId['fleet-explorer'].unlocked, true);
assert.strictEqual(byId['streak-4'].unlocked, true);
assert.strictEqual(byId['secret-road-warrior'].secret, true);
assert.strictEqual(byId['secret-road-warrior'].unlocked, true, '270m travel day unlocks Road Warrior');
assert.strictEqual(byId['secret-beast'].secret, true);
assert.strictEqual(byId['secret-beast'].unlocked, false);

assert.strictEqual(ms.driverRank(0), 'Fresh on Site');
assert.strictEqual(ms.driverRank(7), 'Road Veteran');
assert.strictEqual(ms.driverRank(15), 'Site Legend');

// Pay History merge (non-overlapping older week included; overlapping week ignored)
const withHist = ms.computeStats(weeks, {
  timeframe: 'all',
  now: new Date('2026-05-01T12:00:00'),
  payHistory: [
    { week: '2026-04-05', grossMins: 2700, breakMins: 150, afterMins: 2550 }, // 42.5h new week -> extends streak to 5!
    { week: '2026-04-12', grossMins: 9999, breakMins: 0, afterMins: 9999 },   // already in weeks -> must not double-count
  ],
});
assert.strictEqual(withHist.weeksLogged, 5, 'Should include non-overlapping payHistory week');
assert.strictEqual(withHist.bestStreak, 5, 'Should extend consecutive streak with payHistory week');
assert.strictEqual(withHist.paidMins, all.paidMins + 2550, 'Should add payHistory afterMins without double-counting');

// Holiday hours & pay estimate
const holHrs = ms.computeHolidayHoursEstimate(weeks, [{ week: '2026-04-05', afterMins: 2700 }]);
assert.ok(holHrs.dailyHours >= holHrs.baseDailyHours, 'Holiday daily hours should be at least base 8h');
assert.strictEqual(holHrs.forDays(5), holHrs.fullWeekHours);

const payApi = require('../pay-estimate.js');
const holPay = ms.computeHolidayPayEstimate(weeks, [{ week: '2026-04-05', afterMins: 2700 }], 'Jak Stewart', payApi);
assert.ok(holPay && holPay.dailyGross >= holPay.baseDailyGross, 'Holiday daily gross should be at least base rate');
assert.ok(holPay.fullWeekTakeHome > 0 && holPay.fullWeekTakeHome < holPay.fullWeekGross, 'Take-home should be positive and below gross');
const fiveDays = holPay.forDays(5);
assert.strictEqual(fiveDays.gross, holPay.fullWeekGross);

console.log('test-milestones.cjs: all assertions passed');
