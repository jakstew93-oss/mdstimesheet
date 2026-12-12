'use strict';
const assert = require('assert');
const ai = require('../ai-assistant.js');

// Access gating
assert.strictEqual(ai.hasAccess('Jak Stewart'), true);
assert.strictEqual(ai.hasAccess('Cody Slack'), false);
assert.strictEqual(ai.hasAccess('Cody Slack', { features: { aiAssistant: ['Jak Stewart', 'Cody Slack'] } }), true);
assert.strictEqual(ai.hasAccess(''), false);

// Shift parser
const now = new Date('2026-12-12T12:00:00');
const s1 = ai.parseShiftPrompt('Today, job 4512, van AB21 XYZ, start 6:30, on site 8 til 4:15, finish 5:30, night away', now);
assert.ok(s1, 'Should parse full shift prompt');
assert.strictEqual(s1.date, '2026-12-12');
assert.strictEqual(s1.jobNumber, '4512');
assert.strictEqual(s1.vehicleReg, 'AB21 XYZ');
assert.strictEqual(s1.startTime, '06:30');
assert.strictEqual(s1.timeOnSite, '08:00');
assert.strictEqual(s1.timeOffSite, '16:15');
assert.strictEqual(s1.endTime, '17:30');
assert.strictEqual(s1.food, true);
assert.strictEqual(s1.hol, false);

const s2 = ai.parseShiftPrompt('Yesterday job 1022 7:30 to 5pm', now);
assert.ok(s2, 'Should parse simple yesterday range');
assert.strictEqual(s2.date, '2026-12-11');
assert.strictEqual(s2.jobNumber, '1022');
assert.strictEqual(s2.startTime, '07:30');
assert.strictEqual(s2.endTime, '17:00');

// Local Q&A
const weeks = {
  '2026-12-13': {
    entries: [
      { id: '1', date: '2026-12-10', jobNumber: '4512', vehicleReg: 'AB21 XYZ', startTime: '06:30', endTime: '20:30', food: false },
    ],
  },
};
const audit = ai.answerLocalQuery('Check this week', { weeksMap: weeks, selectedWeek: '2026-12-13', now });
assert.strictEqual(audit.type, 'text');
assert.ok(audit.text.includes('Night Away unticked'), 'Should flag 14h shift without Night Away');

const search = ai.answerLocalQuery('When was I last on job 4512?', { weeksMap: weeks, selectedWeek: '2026-12-13', now });
assert.strictEqual(search.type, 'text');
assert.ok(search.text.includes('2026-12-10') && search.text.includes('AB21 XYZ'));

console.log('test-ai-assistant.cjs: all assertions passed');
