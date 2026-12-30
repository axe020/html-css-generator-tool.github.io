const property = document.getElementById('property');
const screenWidth = document.getElementById('screenWidth');
const previewInfo = document.getElementById('previewInfo');
const previewText = document.getElementById('previewText');
const previewBar = document.getElementById('previewBar');
const note = document.getElementById('note');

const TAILWIND_PREFIXES = {
    'font-size': 'text-[length:',
    'padding': 'p-[',
    'margin': 'm-[',
    'gap': 'gap-['
};

// All in pixels
const state = { minSize: 16, maxSize: 32, minWidth: 320, maxWidth: 1280, root: 16 };

const showFields = bindFields(document.querySelector('.controls'), () => state, update);
property.addEventListener('change', update);
screenWidth.addEventListener('input', updatePreview);
showFields();
update();

// Rounds to four decimals and drops trailing zeros
function round(value) {
    return Number(value.toFixed(4));
}

// How many pixels the size grows for each pixel of screen width
function getSlope() {
    return (state.maxSize - state.minSize) / (state.maxWidth - state.minWidth);
}

function getClamp() {
    const { minSize, maxSize, minWidth, root } = state;
    const slope = getSlope();
    const vw = round(slope * 100);
    const base = round((minSize - slope * minWidth) / root);
    const fluid = `${base}rem ${vw < 0 ? '-' : '+'} ${Math.abs(vw)}vw`;
    // clamp() needs the smaller size first, even when the size shrinks on wide screens
    const smallest = round(Math.min(minSize, maxSize) / root);
    const largest = round(Math.max(minSize, maxSize) / root);
    return `clamp(${smallest}rem, ${fluid}, ${largest}rem)`;
}

function update() {
    const valid = state.minWidth < state.maxWidth;
    if (valid) {
        const clamp = getClamp();
        const css = `.fluid {\n    ${property.value}: ${clamp};\n}`;
        const tailwindValue = clamp.replace(/, /g, ',').replace(/ /g, '_');
        setCode({
            css,
            scss: cssToScss(css),
            tailwind: `<div class="${TAILWIND_PREFIXES[property.value]}${tailwindValue}]"></div>`
        });
    } else {
        const message = 'The smallest screen must be narrower than the largest screen';
        setCode({ css: `/* ${message} */`, scss: `/* ${message} */`, tailwind: `<!-- ${message} -->` });
    }
    updateNote(valid);
    updatePreview();
}

function updateNote(valid) {
    const { minSize, maxSize } = state;
    if (!valid) {
        note.textContent = 'The smallest screen must be narrower than the largest screen.';
    } else if (property.value === 'font-size' && Math.max(minSize, maxSize) > 2.5 * Math.min(minSize, maxSize)) {
        note.textContent = 'The largest text is more than 2.5 times the smallest, so some people may not be able to zoom it to 200%.';
    } else {
        note.textContent = '';
    }
}

function updatePreview() {
    const { minSize, maxSize, minWidth, maxWidth } = state;
    const width = Number(screenWidth.value);
    const isText = property.value === 'font-size';
    previewText.hidden = !isText;
    previewBar.hidden = isText;
    if (minWidth >= maxWidth) {
        previewInfo.textContent = '';
        return;
    }

    const fluid = minSize + getSlope() * (width - minWidth);
    const size = Math.min(Math.max(minSize, maxSize), Math.max(Math.min(minSize, maxSize), fluid));
    previewInfo.textContent = `${width}px screen: ${property.value} is ${Number(size.toFixed(1))}px`;
    previewText.style.fontSize = `${size}px`;
    previewBar.style.width = `${size}px`;
}
