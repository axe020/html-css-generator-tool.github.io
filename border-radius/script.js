const mode = document.getElementById('mode');
const unit = document.getElementById('unit');
const linkCorners = document.getElementById('linkCorners');
const cornerControls = document.getElementById('cornerControls');
const blobControls = document.getElementById('blobControls');
const presetList = document.getElementById('presets');
const previewBox = document.getElementById('previewBox');
const boxColor = document.getElementById('boxColor');
const boxWidth = document.getElementById('boxWidth');

const CORNERS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];
const SIDES = ['top', 'right', 'bottom', 'left'];
const MAX_RADIUS = { px: 150, '%': 100 };

// Corner sizes use the chosen unit. The sides are where a blob's curves meet, in percent.
const state = {
    topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0,
    top: 50, right: 50, bottom: 50, left: 50
};

const PRESETS = [
    { name: 'Rounded', unit: 'px', corners: [16, 16, 16, 16] },
    { name: 'Circle', unit: '%', corners: [50, 50, 50, 50] },
    { name: 'Leaf', unit: 'px', corners: [0, 100, 0, 100] },
    { name: 'Tab', unit: 'px', corners: [24, 24, 0, 0] },
    { name: 'Speech Bubble', unit: 'px', corners: [32, 32, 32, 0] }
];

const showCorners = bindFields(cornerControls, () => state, (field) => {
    if (linkCorners.checked) CORNERS.forEach(corner => state[corner] = state[field]);
    update();
});
const showSides = bindFields(blobControls, () => state, update);

mode.addEventListener('change', update);
unit.addEventListener('change', () => {
    setUnit(unit.value);
    update();
});
linkCorners.addEventListener('change', () => {
    if (!linkCorners.checked) return;
    CORNERS.forEach(corner => state[corner] = state.topLeft);
    showCorners();
    update();
});
document.getElementById('randomBlob').addEventListener('click', randomizeBlob);
[boxColor, boxWidth].forEach(input => input.addEventListener('input', updatePreviewBox));

PRESETS.forEach(preset => {
    const button = document.createElement('button');
    button.className = 'preset';
    button.textContent = preset.name;
    button.addEventListener('click', () => applyPreset(preset));
    presetList.appendChild(button);
});

updatePreviewBox();
applyPreset(PRESETS[0]);

function applyPreset(preset) {
    mode.value = 'corners';
    CORNERS.forEach((corner, i) => state[corner] = preset.corners[i]);
    linkCorners.checked = new Set(preset.corners).size === 1;
    setUnit(preset.unit);
    update();
}

function setUnit(value) {
    unit.value = value;
    cornerControls.querySelectorAll('[data-field]').forEach(input => input.max = MAX_RADIUS[value]);
    CORNERS.forEach(corner => state[corner] = Math.min(MAX_RADIUS[value], state[corner]));
    showCorners();
}

function randomizeBlob() {
    SIDES.forEach(side => state[side] = 20 + Math.round(Math.random() * 60));
    showSides();
    update();
}

function getRadius() {
    if (mode.value === 'blob') {
        // The two curves on each side add up to 100%, so the outline has no straight parts
        const { top, right, bottom, left } = state;
        return `${top}% ${100 - top}% ${100 - bottom}% ${bottom}% / ${left}% ${right}% ${100 - right}% ${100 - left}%`;
    }
    const values = CORNERS.map(corner => state[corner] === 0 ? '0' : `${state[corner]}${unit.value}`);
    return new Set(values).size === 1 ? values[0] : values.join(' ');
}

function update() {
    const isBlob = mode.value === 'blob';
    cornerControls.hidden = isBlob;
    blobControls.hidden = !isBlob;

    const radius = getRadius();
    const css = `.shape {\n    border-radius: ${radius};\n}`;
    previewBox.style.borderRadius = radius;
    setCode({
        css,
        scss: cssToScss(css),
        tailwind: `<div class="rounded-[${radius.replace(/ \/ /g, '/').replace(/ /g, '_')}]"></div>`
    });
}

function updatePreviewBox() {
    previewBox.style.backgroundColor = boxColor.value;
    previewBox.style.width = `${boxWidth.value}px`;
}
