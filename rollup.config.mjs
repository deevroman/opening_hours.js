// SPDX-FileCopyrightText: © opening_hours.js contributors
// SPDX-License-Identifier: CC0-1.0
import common from '@rollup/plugin-commonjs';
import nodeResolve from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';
import yaml from '@rollup/plugin-yaml';
import json from '@rollup/plugin-json';
import { readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import MagicString from 'magic-string';

// YAML plugin only for non-holiday files (e.g., word_error_correction.yaml)
// Holiday data now comes from generated-openholidays.mjs
const yamlPlugin = yaml({
    include: ['**/*.yaml', '!**/holidays/*.yaml']
});

const terserConfig = {
    format: {
        comments: /@preserve|@license|@cc_on|SPDX-FileCopyrightText|©|\(c\)/i,
    },
};

const globals = {
    'suncalc': 'SunCalc'
};

// Build configuration without bundled dependencies
const configWithoutDeps = {
    input: './src/index.js',
    plugins: [yamlPlugin, json()],
    external: ['suncalc'],
    output: [
        // ESM build
        {
            file: 'build/opening_hours.esm.mjs',
            format: 'esm',
            sourcemap: true,
        },
        // UMD build
        {
            name: 'opening_hours',
            file: 'build/opening_hours.js',
            format: 'umd',
            globals,
        },
        // UMD build (minified)
        {
            name: 'opening_hours',
            file: 'build/opening_hours.min.js',
            format: 'umd',
            globals,
            plugins: [terser(terserConfig)],
            sourcemap: true,
        }
    ]
};

// Build configuration with bundled dependencies (UMD only)
const configWithDeps = {
    input: './src/index.js',
    plugins: [
        nodeResolve(),
        common(),
        yamlPlugin,
        json(),
    ],
    output: [
        // UMD build (with dependencies)
        {
            name: 'opening_hours',
            file: 'build/opening_hours+deps.js',
            format: 'umd',
        },
        // UMD build (with dependencies, minified)
        {
            name: 'opening_hours',
            file: 'build/opening_hours+deps.min.js',
            format: 'umd',
            plugins: [terser(terserConfig)],
            sourcemap: true,
        }
    ]
};

// The lite build uses placeholder holidays and omits error-correction data.
const configLite = {
    input: './src/index.js',
    plugins: [
        {
            name: 'lite-data',
            transform(code, id) {
                if (!id.endsWith('/src/index.js')) return;
                const ast = this.parse(code);
                const constructor = ast.body.find(node => node.type === 'ExportDefaultDeclaration')?.declaration;
                if (constructor?.type !== 'FunctionDeclaration' || !code.startsWith('/*')) {
                    this.error('Cannot identify the lite constructor or license notice.');
                }
                const edited = new MagicString(code);
                const licenseEnd = code.indexOf('*/');
                if (licenseEnd < 0) this.error('Cannot identify the end of the license notice.');
                edited.remove(0, licenseEnd + 2);
                const methods = constructor.body.body.filter(node =>
                    node.type === 'ExpressionStatement'
                    && node.expression.type === 'AssignmentExpression'
                    && node.expression.left.type === 'MemberExpression'
                    && node.expression.left.object.type === 'ThisExpression');
                if (methods.length === 0) this.error('Cannot find constructor methods to remove.');
                for (const method of methods) edited.remove(method.start, method.end);
                const tokenDeclaration = constructor.body.body.find(node =>
                    node.type === 'VariableDeclaration' && node.declarations.some(declaration =>
                        declaration.id.type === 'Identifier' && declaration.id.name === 'tokens'
                        && declaration.init?.type === 'CallExpression'
                        && declaration.init.callee.type === 'Identifier' && declaration.init.callee.name === 'tokenize'));
                if (!tokenDeclaration) this.error('Cannot find the tokenizer call in the lite constructor.');
                edited.prepend('import { validateLiteTokens } from \'./lite-validation.mjs\';\n');
                edited.appendLeft(tokenDeclaration.end, '\n    validateLiteTokens(tokens, parsing_warnings);');
                return { code: edited.toString(), map: edited.generateMap({ hires: true }) };
            },
            generateBundle() {
                const source = readFileSync('src/index.js', 'utf8');
                const end = source.indexOf('*/');
                if (!source.startsWith('/*') || end < 0) this.error('Cannot identify the license notice.');
                const notices = new Set();
                for (const id of this.getModuleIds()) {
                    if (!id.includes('/src/') || !this.getModuleInfo(id)?.isIncluded) continue;
                    const moduleSource = readFileSync(id, 'utf8');
                    for (const notice of moduleSource.match(/SPDX-(?:FileCopyrightText|License-Identifier):[^\r\n]*/g) ?? []) {
                        notices.add(notice.trim());
                    }
                }
                const contents = source.slice(0, end + 2) + '\n\nIncluded module notices:\n'
                    + [...notices].sort().join('\n') + '\n';
                this.emitFile({ type: 'asset', fileName: 'opening_hours.lite.LICENSE.txt', source: contents });
            },
            resolveId(source, importer) {
                if (importer?.endsWith('/src/index.js') && source === './holidays/generated-openholidays.mjs') {
                    return this.resolve('./holidays/lite-holidays.mjs', importer, { skipSelf: true });
                }
                if (importer?.endsWith('/src/tokenizer.mjs')) {
                    if (source === './locale-resolver/layers.json') return '\0lite-layers';
                    if (source === './locales/word_error_correction.yaml') return '\0lite-corrections';
                }
                if (importer?.endsWith('/src/variable-times.mjs') && source === 'suncalc') return '\0lite-suncalc';
                if (importer?.endsWith('/src/locales/i18n.js') && source === './translations.yaml') return '\0lite-translations';
            },
            load(id) {
                if (id === '\0lite-layers') {
                    const layers = JSON.parse(readFileSync('src/locale-resolver/layers.json', 'utf8'));
                    layers.universal = { weekday: {}, month: {} };
                    layers.crossLocale = {};
                    layers.regionLangs = {};
                    return `export default ${JSON.stringify(layers)};`;
                }
                if (id === '\0lite-corrections') {
                    return 'export default { literal: {}, regex: {}, ambiguous: {} };';
                }
                if (id === '\0lite-suncalc') {
                    return 'export function getTimes() { throw new Error("Solar time calculation is unavailable in the lite build"); }';
                }
                if (id === '\0lite-translations') {
                    const translations = parseYaml(readFileSync('src/locales/translations.yaml', 'utf8'));
                    return `export default ${JSON.stringify({ en: translations.en })};`;
                }
            },
        },
        nodeResolve(),
        common(),
        yamlPlugin,
        json(),
    ],
    output: {
        name: 'opening_hours',
        file: 'opening_hours.lite.min.js',
        format: 'umd',
        banner: '/*! @license Based on opening_hours.js: https://github.com/opening-hours/opening_hours.js | Copyright and license notices: opening_hours.lite.LICENSE.txt */',
        plugins: [terser({ format: { comments: /@license/i } })],
        sourcemap: true,
    },
};

const configSite = {
    input: './site/js/main.js',
    plugins: [nodeResolve(), common(), yamlPlugin, json()],
    output: {
        file: 'site/js/main.bundle.js',
        format: 'esm',
        plugins: [terser(terserConfig)],
        sourcemap: true,
    },
};

export default [configWithoutDeps, configWithDeps, configLite, configSite];
