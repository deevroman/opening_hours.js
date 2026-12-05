// SPDX-FileCopyrightText: © opening_hours.js contributors
// SPDX-License-Identifier: LGPL-3.0-only

/**
 * Reject the tokenizer's corrections for nonstandard time notation and empty rules.
 * @param {import('./parser-token-types.d.ts').ParserTokenRule[]} rules Tokenized rules.
 * @param {Array<[number|string, number, string, string, ...unknown[]]>} warnings Parser warnings.
 */
export function validateLiteTokens(rules, warnings) {
    const invalidTime = warnings.find(warning =>
        warning[2] === 'hour_min_separator' || warning[2] === 'please_use_ok_for_ko');
    if (invalidTime) throw invalidTime[3];

    for (const [tokens] of rules) {
        if (tokens.length === 0) throw 'Empty rule is not allowed.';
        if (tokens[tokens.length - 1][1] === ',') throw 'A rule cannot end with a comma.';
    }
}
