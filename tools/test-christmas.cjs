'use strict';
const assert = require('assert');
const xmas = require('../christmas.js');

const day = s => new Date(s + 'T12:00:00');

assert.strictEqual(xmas.isChristmasWindow(day('2026-11-30')), false);
assert.strictEqual(xmas.isChristmasWindow(day('2026-12-01')), true);
assert.strictEqual(xmas.isChristmasWindow(day('2026-12-11')), true);
assert.strictEqual(xmas.isChristmasWindow(day('2026-12-25')), true);
assert.strictEqual(xmas.isChristmasWindow(day('2027-01-05')), true);
assert.strictEqual(xmas.isChristmasWindow(day('2027-01-06')), false);
assert.strictEqual(xmas.isChristmasWindow(day('2026-07-01'), 'on'), true);
assert.strictEqual(xmas.isChristmasWindow(day('2026-12-25'), 'off'), false);

const g11 = xmas.greetingFor(day('2026-12-11'), 'Jak Stewart');
assert.ok(g11.title.includes('Jak'));
assert.strictEqual(g11.badge, '14 days to Christmas');

const g25 = xmas.greetingFor(day('2026-12-25'), 'Cody Slack');
assert.ok(g25.title.includes('Merry Christmas, Cody'));
assert.strictEqual(g25.badge, 'Christmas Day');

const gJan = xmas.greetingFor(day('2027-01-01'), 'Ash Kemp');
assert.ok(gJan.title.includes('Happy New Year, Ash'));

console.log('test-christmas.cjs: all assertions passed');
