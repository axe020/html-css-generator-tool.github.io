/**
 * CSS Converter Tool
 * This tool provides functionality to convert CSS to LESS, SCSS, and Tailwind formats.
 * It handles color variable extraction, nested selectors, media queries, and proper code formatting.
 */

// DOM Elements
const cssInput = document.getElementById('cssInput');
const convertType = document.getElementById('convertType');
const convertBtn = document.getElementById('convertBtn');
const outputCode = document.getElementById('outputCode');
const copyButton = document.getElementById('copyCode');
const modal = document.getElementById('modal');
const howToUseButton = document.getElementById('howToUse');
const closeButton = document.querySelector('.close-button');
const snackbar = document.getElementById('snackbar');

// Event Listeners
convertBtn.addEventListener('click', () => {
    if (!cssInput.value.trim()) {
        showSnackbar('Please enter CSS code to convert');
        return;
    }
    convertCSS();
});
cssInput.addEventListener('input', convertCSS);
convertType.addEventListener('change', convertCSS);
copyButton.addEventListener('click', copyToClipboard);
howToUseButton.addEventListener('click', showModal);
closeButton.addEventListener('click', hideModal);
modal.addEventListener('click', (e) => {
    if (e.target === modal) hideModal();
});

/**
 * Converts the input to the selected format and shows the result
 */
function convertCSS() {
    const css = cssInput.value.trim();
    if (!css) {
        outputCode.textContent = '';
        return;
    }

    try {
        const nodes = parseCss(css);
        outputCode.textContent = convertType.value === 'tailwind'
            ? convertToTailwind(nodes)
            : convertToPreprocessor(nodes, SYNTAX[convertType.value]);
    } catch (error) {
        outputCode.textContent = `/* Could not convert: ${error.message} */`;
    }
}

/* ---------- CSS parsing ---------- */

/**
 * Parses CSS into a tree of nodes:
 * - { type: 'comment', text }
 * - { type: 'statement', text }          a declaration, or an at-rule such as @import
 * - { type: 'block', prelude, children } a rule, or an at-rule such as @media
 */
function parseCss(css) {
    let pos = 0;

    function parseNodes(isTopLevel) {
        const nodes = [];
        let buffer = '';
        let depth = 0;

        const flush = () => {
            if (buffer.trim()) nodes.push({ type: 'statement', text: buffer.trim() });
            buffer = '';
        };

        while (pos < css.length) {
            const char = css[pos];

            if (css.startsWith('/*', pos)) {
                const end = css.indexOf('*/', pos + 2);
                if (end === -1) throw new Error('a comment is not closed');
                if (!buffer.trim()) nodes.push({ type: 'comment', text: css.slice(pos, end + 2) });
                pos = end + 2;
            } else if (char === '"' || char === "'") {
                let end = pos + 1;
                while (end < css.length && css[end] !== char) end += css[end] === '\\' ? 2 : 1;
                if (end >= css.length) throw new Error('a quote is not closed');
                buffer += css.slice(pos, end + 1);
                pos = end + 1;
            } else if (char === '\\') {
                buffer += css.slice(pos, pos + 2);
                pos += 2;
            } else if (depth === 0 && char === '{') {
                pos++;
                const prelude = buffer.trim().replace(/\s+/g, ' ');
                buffer = '';
                if (!prelude) throw new Error('a { has no selector before it');
                nodes.push({ type: 'block', prelude, children: parseNodes(false) });
            } else if (depth === 0 && char === '}') {
                if (isTopLevel) throw new Error('there is an extra }');
                pos++;
                flush();
                return nodes;
            } else if (depth === 0 && char === ';') {
                pos++;
                flush();
            } else {
                if (char === '(') depth++;
                if (char === ')') depth = Math.max(0, depth - 1);
                buffer += char;
                pos++;
            }
        }

        if (depth > 0) throw new Error('a ( is not closed');
        if (!isTopLevel) throw new Error('a } is missing');
        flush();
        return nodes;
    }

    return parseNodes(true);
}

/** Splits text on a separator, ignoring separators inside brackets or quotes */
function splitOutside(text, separator) {
    const parts = [];
    let depth = 0;
    let quote = '';
    let current = '';
    for (const char of text) {
        if (quote) {
            if (char === quote) quote = '';
        } else if (char === '"' || char === "'") {
            quote = char;
        } else if (char === '(' || char === '[') {
            depth++;
        } else if (char === ')' || char === ']') {
            depth--;
        } else if (depth === 0 && (separator === ' ' ? /\s/.test(char) : char === separator)) {
            parts.push(current.trim());
            current = '';
            continue;
        }
        current += char;
    }
    parts.push(current.trim());
    return parts.filter(Boolean);
}

/** Splits "property: value" at the first colon */
function parseDeclaration(text) {
    const colon = text.indexOf(':');
    if (colon === -1 || text.startsWith('@')) return null;
    const property = text.slice(0, colon).trim();
    return {
        property: property.startsWith('--') ? property : property.toLowerCase(),
        value: text.slice(colon + 1).trim().replace(/\s*\n\s*/g, ' ')
    };
}

/* ---------- LESS and SCSS ---------- */

const SYNTAX = {
    less: {
        variable: name => `@${name}`,
        mixin: (name, condition) => `.${name}(@rules) {\n  @media ${condition} {\n    @rules();\n  }\n}`,
        open: name => `.${name}({`,
        close: '});'
    },
    scss: {
        variable: name => `$${name}`,
        mixin: (name, condition) => `@mixin ${name} {\n  @media ${condition} {\n    @content;\n  }\n}`,
        open: name => `@include ${name} {`,
        close: '}'
    }
};

// Text in url() and quotes is matched first so that colors inside it are left alone
const COLOR_PATTERN = /url\([^)]*\)|"[^"]*"|'[^']*'|#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgb|hsl)a?\([^()]*\)/gi;

/**
 * Converts parsed CSS to LESS or SCSS:
 * - repeated and single colors become variables
 * - related selectors are nested, keeping the original order of the rules
 * - each media query becomes a reusable mixin
 */
function convertToPreprocessor(nodes, syntax) {
    const colors = new Map();
    const mixins = new Map();

    function formatDeclaration(text) {
        const declaration = parseDeclaration(text);
        if (!declaration) return `${text};`;
        let { property, value } = declaration;
        if (!property.startsWith('--')) {
            value = value.replace(COLOR_PATTERN, (match) => {
                if (/^(url|"|')/i.test(match)) return match;
                const key = match.toLowerCase().replace(/\s+/g, '');
                if (!colors.has(key)) {
                    colors.set(key, { name: syntax.variable(`color-${colors.size + 1}`), value: match });
                }
                return colors.get(key).name;
            });
        }
        return `${property}: ${value};`;
    }

    function mixinName(condition) {
        if (!mixins.has(condition)) {
            const base = 'media-' + condition.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            const taken = [...mixins.values()];
            let name = base;
            for (let i = 2; taken.includes(name); i++) name = `${base}-${i}`;
            mixins.set(condition, name);
        }
        return mixins.get(condition);
    }

    function render(list, indent, canNest) {
        const pad = '  '.repeat(indent);
        const lines = [];
        list.forEach((node, index) => {
            const previous = list[index - 1];
            if (previous && (node.type === 'block' || previous.type === 'block')
                && previous.type !== 'comment') lines.push('');

            if (node.type === 'comment') {
                lines.push(pad + node.text);
            } else if (node.type === 'statement') {
                lines.push(pad + formatDeclaration(node.text));
            } else {
                const media = node.prelude.match(/^@media\s*(.+)$/i);
                const isAtRule = node.prelude.startsWith('@');
                const nestChildren = canNest && /^@(media|supports|layer|container)\b/i.test(node.prelude);
                const children = nestChildren ? nestRules(node.children) : node.children;
                const open = media ? syntax.open(mixinName(media[1]))
                    : isAtRule ? `${node.prelude} {`
                    : `${splitOutside(node.prelude, ',').join(`,\n${pad}`)} {`;
                lines.push(pad + open, ...render(children, indent + 1, canNest), pad + (media ? syntax.close : '}'));
            }
        });
        return lines;
    }

    const body = render(nestRules(nodes), 0, true).join('\n');
    const variables = [...colors.values()].map(color => `${color.name}: ${color.value};`).join('\n');
    const mixinCode = [...mixins].map(([condition, name]) => syntax.mixin(name, condition)).join('\n\n');
    return [variables, mixinCode, body].filter(Boolean).join('\n\n') + '\n';
}

/**
 * Nests rules under the rule before them when their selector extends it.
 * Only neighbours are nested, so the order of the compiled CSS never changes.
 */
function nestRules(nodes) {
    const result = [];
    nodes.forEach(node => {
        if (node.type !== 'block' || node.prelude.startsWith('@')) {
            result.push(node);
            return;
        }
        const rule = { ...node, full: node.prelude, children: [...node.children] };
        const previous = result[result.length - 1];
        if (!previous || !previous.full || !nestInto(previous, rule)) result.push(rule);
    });
    return result;
}

function nestInto(parent, rule) {
    if (splitOutside(parent.full, ',').length > 1 || splitOutside(rule.full, ',').length > 1) return false;
    // A pseudo-element cannot have anything nested inside it
    if (parent.full.includes('::') || !rule.full.startsWith(parent.full)) return false;

    const rest = rule.full.slice(parent.full.length);
    if (!/^[\s>+~:.[#]/.test(rest)) return false;

    const last = parent.children[parent.children.length - 1];
    if (last && last.full && nestInto(last, rule)) return true;

    rule.prelude = /^[\s>+~]/.test(rest) ? rest.trim() : `&${rest}`;
    parent.children.push(rule);
    return true;
}

/* ---------- Tailwind CSS ---------- */

const PSEUDO_VARIANTS = {
    ':hover': 'hover', ':focus': 'focus', ':active': 'active', ':visited': 'visited',
    ':disabled': 'disabled', ':checked': 'checked', ':focus-visible': 'focus-visible',
    ':focus-within': 'focus-within', ':first-child': 'first', ':last-child': 'last',
    ':nth-child(odd)': 'odd', ':nth-child(even)': 'even',
    '::before': 'before', ':before': 'before', '::after': 'after', ':after': 'after',
    '::placeholder': 'placeholder'
};

const BREAKPOINTS = { 640: 'sm', 768: 'md', 1024: 'lg', 1280: 'xl', 1536: '2xl' };

/**
 * Converts parsed CSS to elements with Tailwind classes, one per selector.
 * Pseudo-classes and media queries become variants such as hover: and md:.
 */
function convertToTailwind(nodes) {
    const elements = new Map();
    const notes = [];

    function visit(list, variants) {
        list.forEach(node => {
            if (node.type === 'comment') return;
            if (node.type === 'statement') {
                notes.push(node.text);
            } else if (/^@media\b/i.test(node.prelude)) {
                visit(node.children, [...variants, mediaVariant(node.prelude.replace(/^@media\s*/i, ''))]);
            } else if (/^@supports\b/i.test(node.prelude)) {
                visit(node.children, [...variants, `[${arbitrary(node.prelude)}]`]);
            } else if (node.prelude.startsWith('@')) {
                notes.push(node.prelude);
            } else {
                splitOutside(node.prelude, ',').forEach(selector => addRule(selector, node.children, variants));
            }
        });
    }

    function addRule(selector, children, variants) {
        const pseudos = [];
        let base = selector;
        for (;;) {
            const match = base.match(/::?[\w-]+(?:\([^()]*\))?$/);
            const variant = match && PSEUDO_VARIANTS[match[0].toLowerCase().replace(/\s+/g, '')];
            if (!variant) break;
            pseudos.unshift(variant);
            base = base.slice(0, match.index);
        }
        base = base.trim() || '*';

        if (!elements.has(base)) elements.set(base, []);
        const prefix = [...variants, ...pseudos].map(variant => `${variant}:`).join('');
        children.forEach(child => {
            const declaration = child.type === 'statement' && parseDeclaration(child.text);
            if (!declaration || !declaration.value) return;
            const important = /\s*!\s*important$/i;
            const mark = important.test(declaration.value) ? '!' : '';
            const value = declaration.value.replace(important, '');
            tailwindClasses(declaration.property, value).forEach(name => {
                elements.get(base).push(prefix + mark + name);
            });
        });
    }

    visit(nodes, []);

    const blocks = [];
    elements.forEach((classes, selector) => {
        const list = [...new Set(classes)].join(' ').replace(/&/g, '&amp;').replace(/"/g, "'");
        blocks.push(`<!-- ${selector.replace(/--/g, '- -')} -->\n<div class="${list}"></div>`);
    });
    if (notes.length) {
        blocks.push(`<!-- No Tailwind class for these, keep them in your CSS:\n     ${notes.join('\n     ').replace(/--/g, '- -')} -->`);
    }
    return blocks.join('\n\n') + '\n';
}

function mediaVariant(condition) {
    const width = condition.match(/^(?:(?:only )?screen and )?\(\s*(min|max)-width\s*:\s*([\d.]+)(px|em|rem)\s*\)$/i);
    if (width) {
        const pixels = parseFloat(width[2]) * (width[3].toLowerCase() === 'px' ? 1 : 16);
        const isMin = width[1].toLowerCase() === 'min';
        return isMin && BREAKPOINTS[pixels] ? BREAKPOINTS[pixels] : `${isMin ? 'min' : 'max'}-[${width[2]}${width[3]}]`;
    }
    if (/^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i.test(condition)) return 'dark';
    if (/^print$/i.test(condition)) return 'print';
    return `[@media_${arbitrary(condition)}]`;
}

/** Formats a value for Tailwind's [square bracket] syntax, which cannot contain spaces */
function arbitrary(value) {
    return value.trim().replace(/\s*,\s*/g, ',').replace(/\s+/g, '_');
}

function toPixels(value) {
    const match = value.match(/^(-?(?:\d+\.?\d*|\.\d+))(px|rem)?$/);
    if (!match || (!match[2] && parseFloat(match[1]) !== 0)) return null;
    return parseFloat(match[1]) * (match[2] === 'rem' ? 16 : 1);
}

const SPACING = new Set([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28,
    32, 36, 40, 44, 48, 52, 56, 60, 64, 72, 80, 96]);

/** A class on Tailwind's spacing scale, such as p-4, or an exact value such as p-[13px] */
function spacing(prefix, value, keywords = {}) {
    if (keywords[value]) return `${prefix}-${keywords[value]}`;
    const pixels = toPixels(value);
    if (pixels !== null) {
        const size = Math.abs(pixels);
        const step = size === 1 ? 'px' : SPACING.has(size / 4) ? size / 4 : null;
        if (step !== null) return `${pixels < 0 ? '-' : ''}${prefix}-${step}`;
    }
    return `${prefix}-[${arbitrary(value)}]`;
}

/** Expands a 1 to 4 value shorthand into the fewest side classes */
function sides(prefix, value, keywords) {
    const parts = splitOutside(value, ' ');
    const [top, right = top, bottom = top, left = right] = parts;
    if (top === right && top === bottom && right === left) return [spacing(prefix, top, keywords)];
    const y = top === bottom ? [spacing(`${prefix}y`, top, keywords)]
        : [spacing(`${prefix}t`, top, keywords), spacing(`${prefix}b`, bottom, keywords)];
    const x = right === left ? [spacing(`${prefix}x`, right, keywords)]
        : [spacing(`${prefix}r`, right, keywords), spacing(`${prefix}l`, left, keywords)];
    return [...y, ...x];
}

function isColor(value) {
    return !value.includes('var(') && CSS.supports('color', value);
}

function color(prefix, value) {
    const named = { white: 'white', black: 'black', transparent: 'transparent', currentcolor: 'current', inherit: 'inherit' };
    if (named[value.toLowerCase()]) return `${prefix}-${named[value.toLowerCase()]}`;
    return `${prefix}-[${isColor(value) ? '' : 'color:'}${arbitrary(value)}]`;
}

function borderWidth(value) {
    const pixels = toPixels(value);
    return pixels === 1 ? 'border' : [0, 2, 4, 8].includes(pixels) ? `border-${pixels}` : `border-[${arbitrary(value)}]`;
}

function gridTracks(prefix, value, max) {
    const repeat = value.match(/^repeat\(\s*(\d+)\s*,\s*(?:1fr|minmax\(\s*0(?:px)?\s*,\s*1fr\s*\))\s*\)$/);
    const tracks = splitOutside(value, ' ');
    const count = repeat ? Number(repeat[1]) : tracks.every(track => track === '1fr') ? tracks.length : 0;
    if (value === 'none') return `${prefix}-none`;
    return count && count <= max ? `${prefix}-${count}` : `${prefix}-[${arbitrary(value)}]`;
}

const FRACTIONS = { '25%': '1/4', '50%': '1/2', '75%': '3/4', '100%': 'full', auto: 'auto' };
const CONTENT_SIZES = { 'fit-content': 'fit', 'min-content': 'min', 'max-content': 'max' };
const POSITIONS = { 'flex-start': 'start', start: 'start', 'flex-end': 'end', end: 'end', center: 'center',
    'space-between': 'between', 'space-around': 'around', 'space-evenly': 'evenly', stretch: 'stretch',
    baseline: 'baseline', normal: 'normal', auto: 'auto' };

// Properties whose value maps directly to one class
const KEYWORDS = {
    display: { block: 'block', 'inline-block': 'inline-block', inline: 'inline', flex: 'flex',
        'inline-flex': 'inline-flex', grid: 'grid', 'inline-grid': 'inline-grid', table: 'table',
        contents: 'contents', 'flow-root': 'flow-root', none: 'hidden' },
    position: { static: 'static', relative: 'relative', absolute: 'absolute', fixed: 'fixed', sticky: 'sticky' },
    visibility: { visible: 'visible', hidden: 'invisible', collapse: 'collapse' },
    'flex-direction': { row: 'flex-row', column: 'flex-col', 'row-reverse': 'flex-row-reverse', 'column-reverse': 'flex-col-reverse' },
    'flex-wrap': { wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse' },
    flex: { 1: 'flex-1', '1 1 0%': 'flex-1', auto: 'flex-auto', '1 1 auto': 'flex-auto', '0 1 auto': 'flex-initial', none: 'flex-none' },
    'flex-grow': { 0: 'grow-0', 1: 'grow' },
    'flex-shrink': { 0: 'shrink-0', 1: 'shrink' },
    'font-weight': { 100: 'font-thin', 200: 'font-extralight', 300: 'font-light', 400: 'font-normal', normal: 'font-normal',
        500: 'font-medium', 600: 'font-semibold', 700: 'font-bold', bold: 'font-bold', 800: 'font-extrabold', 900: 'font-black' },
    'font-style': { italic: 'italic', normal: 'not-italic' },
    'line-height': { 1: 'leading-none', 1.25: 'leading-tight', 1.375: 'leading-snug', 1.5: 'leading-normal',
        1.625: 'leading-relaxed', 2: 'leading-loose' },
    'text-align': { left: 'text-left', center: 'text-center', right: 'text-right', justify: 'text-justify', start: 'text-start', end: 'text-end' },
    'text-transform': { uppercase: 'uppercase', lowercase: 'lowercase', capitalize: 'capitalize', none: 'normal-case' },
    'text-decoration': { underline: 'underline', 'line-through': 'line-through', overline: 'overline', none: 'no-underline' },
    'white-space': { normal: 'whitespace-normal', nowrap: 'whitespace-nowrap', pre: 'whitespace-pre',
        'pre-line': 'whitespace-pre-line', 'pre-wrap': 'whitespace-pre-wrap' },
    'object-fit': { contain: 'object-contain', cover: 'object-cover', fill: 'object-fill', none: 'object-none', 'scale-down': 'object-scale-down' },
    'box-sizing': { 'border-box': 'box-border', 'content-box': 'box-content' },
    'box-shadow': { none: 'shadow-none' },
    'pointer-events': { none: 'pointer-events-none', auto: 'pointer-events-auto' },
    'user-select': { none: 'select-none', text: 'select-text', all: 'select-all', auto: 'select-auto' },
    cursor: { pointer: 'cursor-pointer', default: 'cursor-default', move: 'cursor-move', text: 'cursor-text',
        wait: 'cursor-wait', 'not-allowed': 'cursor-not-allowed', grab: 'cursor-grab', auto: 'cursor-auto' },
    'border-style': { solid: 'border-solid', dashed: 'border-dashed', dotted: 'border-dotted', double: 'border-double', none: 'border-none' }
};

const TEXT_SIZES = { 12: 'xs', 14: 'sm', 16: 'base', 18: 'lg', 20: 'xl', 24: '2xl', 30: '3xl', 36: '4xl',
    48: '5xl', 60: '6xl', 72: '7xl', 96: '8xl', 128: '9xl' };
const RADII = { 0: 'rounded-none', 4: 'rounded', 6: 'rounded-md', 8: 'rounded-lg', 12: 'rounded-xl', 16: 'rounded-2xl',
    24: 'rounded-3xl', 9999: 'rounded-full' };
const SIDE_LETTERS = { top: 't', right: 'r', bottom: 'b', left: 'l' };

/** Returns the Tailwind classes for one CSS declaration */
function tailwindClasses(property, value) {
    const exact = [`[${property}:${arbitrary(value)}]`];
    const keyword = KEYWORDS[property] && KEYWORDS[property][value.toLowerCase()];
    if (keyword) return [keyword];

    const side = property.match(/^(margin|padding)-(top|right|bottom|left)$/);
    if (side) return [spacing(side[1][0] + SIDE_LETTERS[side[2]], value, side[1] === 'margin' ? { auto: 'auto' } : {})];

    switch (property) {
        case 'margin': return sides('m', value, { auto: 'auto' });
        case 'padding': return sides('p', value);
        case 'gap': {
            const [row, column = row] = splitOutside(value, ' ');
            return row === column ? [spacing('gap', row)] : [spacing('gap-y', row), spacing('gap-x', column)];
        }
        case 'row-gap': return [spacing('gap-y', value)];
        case 'column-gap': return [spacing('gap-x', value)];

        case 'width': return [spacing('w', value, { ...FRACTIONS, ...CONTENT_SIZES, '100vw': 'screen' })];
        case 'height': return [spacing('h', value, { ...FRACTIONS, ...CONTENT_SIZES, '100vh': 'screen' })];
        case 'min-width': return [spacing('min-w', value, { ...CONTENT_SIZES, '100%': 'full' })];
        case 'max-width': return [spacing('max-w', value, { ...CONTENT_SIZES, '100%': 'full', none: 'none' })];
        case 'min-height': return [spacing('min-h', value, { ...CONTENT_SIZES, '100%': 'full', '100vh': 'screen' })];
        case 'max-height': return [spacing('max-h', value, { ...CONTENT_SIZES, '100%': 'full', '100vh': 'screen', none: 'none' })];

        case 'top': case 'right': case 'bottom': case 'left': return [spacing(property, value, FRACTIONS)];
        case 'inset': return splitOutside(value, ' ').length === 1 ? [spacing('inset', value, FRACTIONS)] : exact;
        case 'z-index': return [/^(0|10|20|30|40|50|auto)$/.test(value) ? `z-${value}` : `z-[${arbitrary(value)}]`];
        case 'overflow': case 'overflow-x': case 'overflow-y':
            return /^(auto|hidden|clip|visible|scroll)$/.test(value) ? [`${property}-${value}`] : exact;

        case 'justify-content': return POSITIONS[value] ? [`justify-${POSITIONS[value]}`] : exact;
        case 'align-items': return POSITIONS[value] ? [`items-${POSITIONS[value]}`] : exact;
        case 'align-self': return POSITIONS[value] ? [`self-${POSITIONS[value]}`] : exact;
        case 'flex': return [`flex-[${arbitrary(value)}]`];
        case 'grid-template-columns': return [gridTracks('grid-cols', value, 12)];
        case 'grid-template-rows': return [gridTracks('grid-rows', value, 6)];

        case 'font-size': {
            const size = TEXT_SIZES[toPixels(value)];
            return [size ? `text-${size}` : `text-[${value.includes('var(') ? 'length:' : ''}${arbitrary(value)}]`];
        }
        case 'line-height': return [`leading-[${arbitrary(value)}]`];
        case 'letter-spacing': return [`tracking-[${arbitrary(value)}]`];
        case 'color': return [color('text', value)];

        case 'background-color': return [color('bg', value)];
        case 'background': return isColor(value) ? [color('bg', value)] : exact;

        case 'border': {
            if (value === 'none' || toPixels(value) === 0) return ['border-0'];
            const classes = splitOutside(value, ' ').map(part =>
                KEYWORDS['border-style'][part] || (isColor(part) || part.includes('var(') ? color('border', part) : borderWidth(part)));
            return classes;
        }
        case 'border-width': return splitOutside(value, ' ').length === 1 ? [borderWidth(value)] : exact;
        case 'border-color': return splitOutside(value, ' ').length === 1 ? [color('border', value)] : exact;
        case 'border-radius': return [RADII[toPixels(value)] || `rounded-[${arbitrary(value)}]`];

        case 'opacity': {
            const percent = Math.round(parseFloat(value) * (value.endsWith('%') ? 1 : 100) * 100) / 100;
            return [percent % 5 === 0 ? `opacity-${percent}` : `opacity-[${arbitrary(value)}]`];
        }
        case 'box-shadow': return [`shadow-[${arbitrary(value)}]`];

        // Everything else uses Tailwind's arbitrary property syntax
        default: return exact;
    }
}

/**
 * Utility function to copy code to clipboard
 */
function copyToClipboard() {
    const code = outputCode.textContent;
    if (!code) {
        showSnackbar('No code to copy');
        return;
    }
    
    navigator.clipboard.writeText(code).then(() => {
        showSnackbar('Code copied to clipboard!');
    });
}

/**
 * UI helper functions for modal and notifications
 */
function showModal() {
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
}

function hideModal() {
    modal.classList.remove('show');
    document.body.style.overflow = '';
}

function showSnackbar(message) {
    snackbar.textContent = message;
    snackbar.className = 'show';
    setTimeout(() => snackbar.className = '', 3000);
} 