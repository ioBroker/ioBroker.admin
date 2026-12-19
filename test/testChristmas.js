const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { christmasSeason, isChristmasTime, isNewYearTime, msUntilMidnight } = requireTs(
    '../src-admin/src/helpers/christmas.ts',
    __filename,
);

describe('Christmas time', () => {
    it('lasts from the 1st of December to the 5th of January', () => {
        assert.equal(isChristmasTime(new Date(2026, 10, 30, 23, 59)), false);
        assert.equal(isChristmasTime(new Date(2026, 11, 1, 0, 0)), true);
        assert.equal(isChristmasTime(new Date(2026, 11, 24, 18)), true);
        assert.equal(isChristmasTime(new Date(2027, 0, 1)), true);
        assert.equal(isChristmasTime(new Date(2027, 0, 5, 23, 59)), true);
        assert.equal(isChristmasTime(new Date(2027, 0, 6, 0, 0)), false);
        assert.equal(isChristmasTime(new Date(2027, 6, 15)), false);
    });

    it('wishes a happy new year from New Year’s Eve on', () => {
        assert.equal(isNewYearTime(new Date(2026, 11, 30, 23, 59)), false);
        assert.equal(isNewYearTime(new Date(2026, 11, 31)), true);
        assert.equal(isNewYearTime(new Date(2027, 0, 5)), true);
        assert.equal(isNewYearTime(new Date(2027, 0, 6)), false);
    });

    it('counts January to the season that began in December', () => {
        assert.equal(christmasSeason(new Date(2026, 11, 24)), 2026);
        assert.equal(christmasSeason(new Date(2027, 0, 3)), 2026);
        assert.equal(christmasSeason(new Date(2027, 11, 1)), 2027);
    });

    it('knows how long it is until midnight', () => {
        assert.equal(msUntilMidnight(new Date(2026, 11, 19, 23)), 3_600_000);
        assert.equal(msUntilMidnight(new Date(2026, 11, 31, 23, 59, 59)), 1000);
    });
});
