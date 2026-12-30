// CSS parsing and LESS/SCSS conversion, shared by the converter and the generators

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

/** Converts a CSS string to SCSS */
function cssToScss(css) {
    return convertToPreprocessor(parseCss(css), SYNTAX.scss).trimEnd();
}
