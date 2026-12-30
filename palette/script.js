const baseColor = document.getElementById('baseColor');
const scheme = document.getElementById('scheme');
const colorName = document.getElementById('colorName');
const swatches = document.getElementById('swatches');
const textColor = document.getElementById('textColor');
const backgroundColor = document.getElementById('backgroundColor');
const sample = document.getElementById('sample');
const ratioText = document.getElementById('ratio');
const results = document.getElementById('results');

// How far each shade is mixed towards white or black. 500 is the chosen color itself.
const SHADES = {
    50: ['#ffffff', 0.95],
    100: ['#ffffff', 0.88],
    200: ['#ffffff', 0.72],
    300: ['#ffffff', 0.52],
    400: ['#ffffff', 0.28],
    500: ['#ffffff', 0],
    600: ['#000000', 0.15],
    700: ['#000000', 0.32],
    800: ['#000000', 0.5],
    900: ['#000000', 0.65]
};

// Steps around the color wheel, in degrees
const HARMONIES = {
    complementary: [0, 180],
    analogous: [0, -30, 30],
    triadic: [0, 120, 240],
    tetradic: [0, 90, 180, 270]
};

// Minimum contrast ratios from WCAG 2. Large text is 24px, or 18.66px bold.
const CHECKS = [
    { name: 'Normal text (AA)', ratio: 4.5 },
    { name: 'Large text (AA)', ratio: 3 },
    { name: 'Normal text (AAA)', ratio: 7 },
    { name: 'Large text (AAA)', ratio: 4.5 }
];

[baseColor, scheme, colorName].forEach(input => input.addEventListener('input', updatePalette));
[textColor, backgroundColor].forEach(input => input.addEventListener('input', updateContrast));

document.getElementById('randomColor').addEventListener('click', () => {
    baseColor.value = hslToHex(Math.random() * 360, 0.5 + Math.random() * 0.5, 0.35 + Math.random() * 0.3);
    updatePalette();
});

document.getElementById('swapColors').addEventListener('click', () => {
    [textColor.value, backgroundColor.value] = [backgroundColor.value, textColor.value];
    updateContrast();
});

swatches.addEventListener('click', (e) => {
    const swatch = e.target.closest('.swatch');
    if (swatch) copyText(swatch.dataset.color, `${swatch.dataset.color} copied to clipboard!`);
});

updatePalette();
updateContrast();

/* ---------- Colors ---------- */

function hexToRgb(hex) {
    return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
}

function rgbToHex(rgb) {
    return '#' + rgb.map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
}

function mix(hex, target, amount) {
    const targetRgb = hexToRgb(target);
    return rgbToHex(hexToRgb(hex).map((value, i) => value + (targetRgb[i] - value) * amount));
}

function hexToHsl(hex) {
    const [r, g, b] = hexToRgb(hex).map(value => value / 255);
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    const lightness = max - range / 2;
    if (range === 0) return [0, 0, lightness];

    const saturation = range / (1 - Math.abs(2 * lightness - 1));
    let hue;
    if (max === r) hue = (g - b) / range;
    else if (max === g) hue = (b - r) / range + 2;
    else hue = (r - g) / range + 4;
    return [hue * 60, saturation, lightness];
}

function hslToHex(hue, saturation, lightness) {
    const amplitude = saturation * Math.min(lightness, 1 - lightness);
    const channel = offset => {
        const k = (((offset + hue / 30) % 12) + 12) % 12;
        return 255 * (lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    return rgbToHex([channel(0), channel(8), channel(4)]);
}

function rotateHue(hex, degrees) {
    if (degrees === 0) return hex;
    const [hue, saturation, lightness] = hexToHsl(hex);
    return hslToHex(hue + degrees, saturation, lightness);
}

// Relative luminance and contrast ratio, as defined by WCAG
function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
    const [dark, light] = [luminance(first), luminance(second)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
}

/* ---------- Palette ---------- */

// Returns the palette as [key, color] pairs
function getPalette() {
    const base = baseColor.value;
    if (scheme.value === 'shades') {
        return Object.entries(SHADES).map(([key, [target, amount]]) => [key, mix(base, target, amount)]);
    }
    return HARMONIES[scheme.value].map((degrees, index) => [String(index + 1), rotateHue(base, degrees)]);
}

// Keeps the name valid in CSS, SCSS and Tailwind
function getName() {
    return colorName.value.toLowerCase().trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^[^a-z]+|-+$/g, '') || 'brand';
}

function updatePalette() {
    const name = getName();
    const palette = getPalette();

    swatches.innerHTML = palette.map(([key, color]) => {
        const label = contrast(color, '#000000') > contrast(color, '#ffffff') ? '#000000' : '#ffffff';
        return `<button class="swatch" data-color="${color}" style="background: ${color}; color: ${label}"
            aria-label="Copy ${name}-${key}, ${color}"><strong>${key}</strong><span>${color}</span></button>`;
    }).join('');

    const lines = (indent, format) => palette.map(([key, color]) => indent + format(key, color)).join('\n');
    setCode({
        css: `:root {\n${lines('    ', (key, color) => `--${name}-${key}: ${color};`)}\n}`,
        scss: lines('', (key, color) => `$${name}-${key}: ${color};`),
        tailwind: `// tailwind.config.js
module.exports = {
    theme: {
        extend: {
            colors: {
                '${name}': {
${lines('                    ', (key, color) => `${key}: '${color}',`)}
                },
            },
        },
    },
};`
    });
}

/* ---------- Contrast ---------- */

function updateContrast() {
    const ratio = contrast(textColor.value, backgroundColor.value);
    sample.style.color = textColor.value;
    sample.style.backgroundColor = backgroundColor.value;
    // Rounded down, so that a ratio just below a limit does not look like a pass
    ratioText.textContent = `${Math.floor(ratio * 100) / 100}:1`;
    results.innerHTML = CHECKS.map(check => {
        const passed = ratio >= check.ratio;
        return `<li class="${passed ? 'pass' : 'fail'}">
            <span class="material-icons" aria-hidden="true">${passed ? 'check_circle' : 'cancel'}</span>
            ${check.name}: ${passed ? 'Pass' : 'Fail'}
        </li>`;
    }).join('');
}
