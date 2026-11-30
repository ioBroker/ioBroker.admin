const assert = require('node:assert/strict');
const { require: requireTs } = require('tsx/cjs/api');
const { INSTANCE_TITLE_WIDTH_KEY, clampInstanceTitleWidth, readInstanceTitleWidth, saveInstanceTitleWidth } = requireTs(
    '../src-admin/src/helpers/instanceTitleWidth.ts',
    __filename,
);

describe('Instance title width', () => {
    let values;
    let storage;

    beforeEach(() => {
        values = new Map();
        storage = {
            getItem: key => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
            removeItem: key => values.delete(key),
        };
    });

    it('defaults to 200 pixels without a saved preference', () => {
        assert.equal(readInstanceTitleWidth(storage), 200);
    });

    it('restores 400 pixels from the UI storage after remount/reload', () => {
        saveInstanceTitleWidth(storage, 400);
        assert.equal(values.get(INSTANCE_TITLE_WIDTH_KEY), '400');
        assert.equal(readInstanceTitleWidth({ ...storage }), 400);
    });

    it('resets by removing only the title width preference', () => {
        storage.setItem('Instances.viewMode', 'true');
        saveInstanceTitleWidth(storage, 400);
        saveInstanceTitleWidth(storage, 200);
        assert.equal(values.has(INSTANCE_TITLE_WIDTH_KEY), false);
        assert.equal(readInstanceTitleWidth(storage), 200);
        assert.equal(storage.getItem('Instances.viewMode'), 'true');
    });

    it('rejects invalid, fractional and out-of-range stored values', () => {
        for (const value of [
            '',
            ' ',
            'null',
            'undefined',
            'NaN',
            'Infinity',
            '{}',
            '[]',
            '400px',
            '-10',
            '0',
            '99',
            '601',
            '1e9',
            '200.5',
        ]) {
            storage.setItem(INSTANCE_TITLE_WIDTH_KEY, value);
            assert.equal(readInstanceTitleWidth(storage), 200, value);
        }
    });

    it('accepts both boundaries', () => {
        for (const value of [100, 600]) {
            saveInstanceTitleWidth(storage, value);
            assert.equal(readInstanceTitleWidth(storage), value);
        }
    });

    it('clamps resizing and validates values before writing', () => {
        for (const [input, expected] of [
            [10, 100],
            [800, 600],
            [399.8, 400],
            [NaN, 200],
            [Infinity, 200],
        ]) {
            assert.equal(clampInstanceTitleWidth(input), expected);
            saveInstanceTitleWidth(storage, input);
            assert.equal(readInstanceTitleWidth(storage), expected);
        }
    });

    it('keeps working if storage access fails', () => {
        const unavailable = {
            getItem() {
                throw new Error('blocked');
            },
            setItem() {
                throw new Error('quota');
            },
            removeItem() {
                throw new Error('blocked');
            },
        };
        assert.equal(readInstanceTitleWidth(unavailable), 200);
        assert.doesNotThrow(() => saveInstanceTitleWidth(unavailable, 400));
        assert.doesNotThrow(() => saveInstanceTitleWidth(unavailable, 200));
    });
});
