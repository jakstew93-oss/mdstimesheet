'use strict';
const assert = require('assert');
const ms = require('../milestones.js');

// Sample weeks spanning 4 consecutive weeks with weekday, weekend, overnight, holiday, early start, and 12h+ shifts.
const weeks = {
  '2026-04-12': {
    entries: [
      { id: '1', date: '2026-04-06', jobNumber: '1001', vehicleReg: 'AB21 XYZ', startTime: '04:30', endTime: '16:30', food: true }, // 12h raw -> 11h paid (60m break), early (<=04:30), night away
      { id: '2', date: '2026-04-07', jobNumber: '1001', vehicleReg: 'AB21 XYZ', startTime: '05:30', endTime: '13:30' }, // 8h raw -> 7.5h paid (after 04:30, should not count as early)
      { id: '3', date: '2026-04-08', jobNumber: '1002', vehicleReg: 'CD22 JKL', startTime: '07:00', endTime: '15:00' }, // 8h raw -> 7.5h paid
      { id: '4', date: '2026-04-09', jobNumber: '1003', vehicleReg: 'EF23 MNO', startTime: '07:00', endTime: '15:00' }, // 8h raw -> 7.5h paid
      { id: '5', date: '2026-04-10', jobNumber: '1004', vehicleReg: 'AB21 XYZ', startTime: '07:00', endTime: '15:00' }, // 8h raw -> 7.5h paid
      { id: '6', date: '2026-04-11', jobNumber: '1005', vehicleReg: 'AB21 XYZ', startTime: '08:00', endTime: '13:00' }, // Sat: 5h raw -> 5h paid (under 6h = 0 break)
    ],
  },
  '2026-04-19': {
    entries: [
      { id: '7', date: '2026-04-13', hol: true }, // Holiday day
      { id: '8', date: '2026-04-14', jobNumber: '1006', vehicleReg: 'AB21 XYZ', startTime: '22:00', endTime: '06:00', food: true }, // Overnight 8h -> 7.5h paid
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

assert.strictEqual(all.shiftCount, 9, 'Should count 9 worked shifts (excluding holiday)');
assert.strictEqual(all.holidayDays, 1, 'Should count 1 holiday day');
assert.strictEqual(all.nightsAway, 2, 'Should count 2 nights away');
assert.strictEqual(all.weekendShifts, 1, 'Should count 1 weekend shift');
assert.strictEqual(all.weekendMins, 300, 'Weekend paid mins should be 300 (5h)');
assert.strictEqual(all.uniqueVans, 3, 'Should count 3 unique vans');
assert.strictEqual(all.topReg.reg, 'AB21 XYZ', 'Top van should be AB21 XYZ');
assert.strictEqual(all.topReg.count, 7, 'Top van count should be 7');
assert.strictEqual(all.uniqueJobs, 8, 'Should count 8 unique job numbers');
assert.strictEqual(all.earlyStarts, 1, 'Should count 1 early start at or before 04:30');
assert.strictEqual(all.earliestStart.time, '04:30', 'Earliest start should be 04:30');
assert.strictEqual(all.longestShift.mins, 720, 'Longest shift should be 12h (720 mins)');
assert.strictEqual(all.maxShiftsInWeek, 6, 'Max shifts in a week should be 6');
assert.strictEqual(all.weeksLogged, 4, 'Should count 4 weeks logged');
assert.strictEqual(all.bestStreak, 4, 'Best streak should be 4 consecutive weeks');
assert.strictEqual(all.currentStreak, 4, 'Current streak should be 4 consecutive weeks');

// Tax year bounds check (UK 6 Apr - 5 Apr)
const ty = ms.ukTaxYearBounds(new Date('2026-04-05T12:00:00'));
assert.strictEqual(ty.start, '2025-04-06');
assert.strictEqual(ty.end, '2026-04-05');
const tyNew = ms.ukTaxYearBounds(new Date('2026-04-06T12:00:00'));
assert.strictEqual(tyNew.start, '2026-04-06');
assert.strictEqual(tyNew.end, '2027-04-05');

// Month timeframe filter
const aprilOnly = ms.computeStats(weeks, { timeframe: 'month', now: new Date('2026-04-28T12:00:00') });
assert.strictEqual(aprilOnly.shiftCount, 9);
const mayOnly = ms.computeStats(weeks, { timeframe: 'month', now: new Date('2026-05-05T12:00:00') });
assert.strictEqual(mayOnly.shiftCount, 0);

// Milestone evaluation
const badges = ms.evaluateMilestones(all);
const byId = Object.fromEntries(badges.map(b => [b.id, b]));
assert.strictEqual(byId['first-shift'].unlocked, true);
assert.strictEqual(byId['full-week'].unlocked, true);
assert.strictEqual(byId['long-haul'].unlocked, true);
assert.strictEqual(byId['fleet-explorer'].unlocked, true);
assert.strictEqual(byId['streak-4'].unlocked, true);
assert.strictEqual(byId['hours-100'].unlocked, false);
assert.strictEqual(byId['streak-12'].unlocked, false);

assert.strictEqual(ms.driverRank(0), 'Fresh on Site');
assert.strictEqual(ms.driverRank(5), 'Road Veteran');
assert.strictEqual(ms.driverRank(12), 'Site Legend');

console.log('test-milestones.cjs: all assertions passed');
