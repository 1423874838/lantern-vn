import test from 'node:test';
import assert from 'node:assert/strict';
import { characters, pageAtOffset, splitPages } from '../pagination.js';
import { normalizePreferences } from '../preferences.js';

test('dialogue font defaults to responsive and restores a selected pixel size', () => {
    for (const value of [undefined, 0, -1, 41, 'bad']) {
        assert.equal(normalizePreferences({ dialogueFontSize: value }).dialogueFontSize, 0);
    }
    for (const value of [12, '21', 40]) {
        assert.equal(normalizePreferences({ dialogueFontSize: value }).dialogueFontSize, Number(value));
    }
});

test('display pages follow measured width and preserve the full text', () => {
    const width = text => characters(text).reduce((n, ch) => n + (ch === 'i' ? 1 : 2), 0);
    const fits = text => width(text) <= 8;
    assert.deepEqual(splitPages('', fits), ['']);
    assert.deepEqual(splitPages('雨iiii夜', fits), ['雨iiii夜']);
    const text = '雨iiii夜猫🐈‍⬛灯影é。'.repeat(12);
    const pages = splitPages(text, fits);
    assert.equal(pages.join(''), text);
    assert.ok(pages.every(page => page && fits(page)));
    assert.deepEqual(pages.flatMap(characters), characters(text));
});

test('page boundaries cover short and very long paragraphs without gaps', () => {
    for (const limit of [1, 2, 31, 32, 33, 64, 127, 350, 351]) {
        const pages = splitPages('字'.repeat(350), s => s.length <= limit);
        assert.equal(pages.length, Math.ceil(350 / limit));
        assert.equal(pages.join('').length, 350);
        assert.ok(pages.every(s => s.length <= limit));
    }
});

test('reflow locates the old page start by its text offset, including emoji', () => {
    const pages = ['雨🌧️', '和风', '天晴'];
    const end = pages[0].length;
    assert.equal(pageAtOffset(pages, 0), 0);
    assert.equal(pageAtOffset(pages, end - 1), 0);
    assert.equal(pageAtOffset(pages, end), 1);
    assert.equal(pageAtOffset(pages, end + 2), 2);
    assert.equal(pageAtOffset(['合并'], end), 0);
});
