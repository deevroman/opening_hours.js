// SPDX-FileCopyrightText: © opening_hours.js contributors
// SPDX-License-Identifier: LGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const full = require('../../build/opening_hours+deps.min.js');
const lite = require('../../opening_hours.lite.min.js');

function parse(Constructor, value, key) {
    try {
        new Constructor(value, null, { tag_key: key });
        return { accepted: true };
    } catch (error) {
        return { accepted: false, error: String(error) };
    }
}

test('lite constructor matches full build for null-location syntax validation', () => {
    const cases = [
        ['24/7', 'opening_hours'],
        ['Mo-Fr 09:00-18:00; PH off', 'opening_hours'],
        ['SH 10:00-12:00', 'opening_hours'],
        ['PH,SH off', 'opening_hours'],
        ['PH +1 day 09:00-12:00', 'opening_hours'],
        ['sunrise-sunset', 'opening_hours'],
        ['(sunrise+01:00)-(sunset-01:00)', 'opening_hours'],
        ['dawn-dusk', 'opening_hours'],
        ['(sunrise+25:00)-sunset', 'opening_hours'],
        ['sunrise-', 'opening_hours'],
        ['Mo-Fr 12:00', 'collection_times'],
        ['Mo-Fr 25:00-26:00', 'opening_hours'],
        ['PH +9 days 10:00-12:00', 'opening_hours'],
        ['PH 12:99-14:00', 'opening_hours'],
        ['', 'opening_hours'],
    ];
    for (const [value, key] of cases) {
        assert.deepEqual(parse(lite, value, key), parse(full, value, key), `${key}: ${value}`);
    }
});

test('lite rejects localized names and word corrections', () => {
    for (const value of ['понедельник-пятница 10:00-18:00', 'Montag-Freitag 10:00-18:00', 'Monday-Friday 10:00-18:00', '24x7', 'weekdays 10:00-18:00', 'holiday off', 'geschlossen']) {
        assert.equal(parse(full, value, 'opening_hours').accepted, true, value);
        assert.equal(parse(lite, value, 'opening_hours').accepted, false, value);
    }
});

test('lite falls back to English messages for other locales', () => {
    let englishError;
    let otherLocaleError;
    try { new lite('', null, { locale: 'en' }); } catch (error) { englishError = String(error); }
    try { new lite('', null, { locale: 'de' }); } catch (error) { otherLocaleError = String(error); }
    assert.ok(englishError);
    assert.equal(otherLocaleError, englishError);
});

test('lite constructor does not expose calculation or formatting methods', () => {
    const instance = new lite('Mo-Fr 09:00-18:00', null, { tag_key: 'opening_hours' });
    assert.deepEqual(Object.keys(instance), []);
    assert.equal(instance.getState, undefined);
    assert.equal(instance.prettifyValue, undefined);
});

test('lite rejects nonstandard time notation and empty rules', () => {
    const invalid = [
        'Mo-Fr 09.00-18.00', 'Mo-Fr 10⁰⁰-18⁰⁰', 'Mo-Fr 10₀₀-18₀₀',
        'Mo-Fr 09:00-18:00; ;', 'Mo-Fr 09:00-18:00;',
        'Mo-Fr 09:00-18:00,', 'Mo-Fr 09:00-18:00,; Sa 10:00-12:00',
    ];
    for (const value of invalid) assert.equal(parse(lite, value, 'opening_hours').accepted, false, value);

    const valid = [
        'Mo-Fr 09:00-18:00; Sa 10:00-12:00',
        'Mo-Fr 09:00-18:00, Sa 10:00-12:00',
        'Mo-Fr 09:00-18:00 "note: 10.00; 10⁰⁰,"',
        'Mo-Fr 09:00-18:00 || "by appointment"',
    ];
    for (const value of valid) assert.equal(parse(lite, value, 'opening_hours').accepted, true, value);
    assert.equal(parse(full, 'Mo-Fr 09.00-18.00', 'opening_hours').accepted, true);
});
