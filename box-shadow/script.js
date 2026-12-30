// DOM Elements
const presetList = document.getElementById('presets');
const layerList = document.getElementById('layers');
const addLayerButton = document.getElementById('addLayer');
const layerControls = document.getElementById('layerControls');
const layerTitle = document.getElementById('layerTitle');
const colorInput = document.getElementById('color');
const insetInput = document.getElementById('inset');
const previewArea = document.getElementById('previewArea');
const previewBox = document.getElementById('previewBox');
const boxColor = document.getElementById('boxColor');
const backgroundColor = document.getElementById('backgroundColor');
const radius = document.getElementById('radius');
const cssCode = document.querySelector('#cssCode code');
const scssCode = document.querySelector('#scssCode code');
const tailwindCode = document.querySelector('#tailwindCode code');
const copyButton = document.getElementById('copyCode');
const snackbar = document.getElementById('snackbar');
const tabButtons = document.querySelectorAll('.tab-button');
const codePanes = document.querySelectorAll('.code-pane');
const modal = document.getElementById('modal');
const howToUseButton = document.getElementById('howToUse');
const closeButton = document.querySelector('.close-button');

function createLayer(x, y, blur, spread, opacity, color = '#000000', inset = false) {
    return { x, y, blur, spread, opacity, color, inset };
}

// "surface" is the preview color for presets that need the box to match its background
const PRESETS = [
    { name: 'Soft', layers: [createLayer(0, 10, 30, 0, 15)] },
    { name: 'Floating', layers: [createLayer(0, 25, 50, -12, 35)] },
    { name: 'Layered', layers: [createLayer(0, 1, 2, 0, 12), createLayer(0, 4, 8, 0, 12), createLayer(0, 16, 32, 0, 12)] },
    { name: 'Hard', layers: [createLayer(8, 8, 0, 0, 100)] },
    { name: 'Glow', layers: [createLayer(0, 0, 30, 4, 60, '#6200ee')] },
    { name: 'Inset', layers: [createLayer(0, 4, 12, 0, 25, '#000000', true)] },
    {
        name: 'Neumorphic',
        surface: '#e0e0e0',
        layers: [createLayer(12, 12, 24, 0, 100, '#bebebe'), createLayer(-12, -12, 24, 0, 100, '#ffffff')]
    }
];

// State
let activeTab = 'css';
let layers = [];
let selected = 0;

// Initial setup
PRESETS.forEach(preset => {
    const button = document.createElement('button');
    button.className = 'preset';
    button.textContent = preset.name;
    button.addEventListener('click', () => applyPreset(preset));
    presetList.appendChild(button);
});
applyPreset(PRESETS[0]);

// Event listeners
layerControls.addEventListener('input', (e) => {
    const field = e.target.dataset.field;
    if (!field) return;
    // An empty number field is left alone, so that it can be retyped
    const value = parseInt(e.target.value);
    if (Number.isNaN(value)) return;

    layers[selected][field] = Math.min(Number(e.target.max), Math.max(Number(e.target.min), value));
    showField(field, e.target);
    updateShadow();
});

// Puts the value in use back into a number field that was left empty or out of range
layerControls.addEventListener('change', (e) => {
    if (e.target.dataset.field) showField(e.target.dataset.field);
});

colorInput.addEventListener('input', () => {
    layers[selected].color = colorInput.value;
    updateShadow();
    renderLayers();
});

insetInput.addEventListener('change', () => {
    layers[selected].inset = insetInput.checked;
    updateShadow();
});

addLayerButton.addEventListener('click', () => {
    layers.push(createLayer(0, 10, 20, 0, 20));
    selectLayer(layers.length - 1);
    updateShadow();
});

layerList.addEventListener('click', (e) => {
    const row = e.target.closest('.layer');
    if (!row) return;
    const index = Number(row.dataset.index);

    if (!e.target.closest('.remove-layer')) {
        selectLayer(index);
        return;
    }
    if (layers.length === 1) {
        showSnackbar('A shadow needs at least one layer');
        return;
    }
    layers.splice(index, 1);
    // Keep the same layer selected, or the nearest one if it was removed
    if (index < selected) selected--;
    selectLayer(Math.min(selected, layers.length - 1));
    updateShadow();
});

[boxColor, backgroundColor, radius].forEach(input => input.addEventListener('input', updatePreviewBox));

// Tab switching
tabButtons.forEach(button => {
    button.addEventListener('click', () => {
        activeTab = button.dataset.tab;

        tabButtons.forEach(btn => btn.classList.toggle('active', btn === button));
        codePanes.forEach(pane => pane.classList.toggle('active', pane.id === `${activeTab}Code`));
    });
});

// Copy code functionality
copyButton.addEventListener('click', () => {
    const codeToCopy = { css: cssCode, scss: scssCode, tailwind: tailwindCode }[activeTab].textContent;
    navigator.clipboard.writeText(codeToCopy).then(() => {
        showSnackbar(`${activeTab === 'tailwind' ? 'Tailwind' : activeTab.toUpperCase()} code copied to clipboard!`);
    });
});

function showSnackbar(message) {
    snackbar.textContent = message;
    snackbar.className = 'show';
    setTimeout(() => snackbar.className = '', 3000);
}

// Modal functionality
function hideModal() {
    modal.classList.remove('show');
    document.body.style.overflow = '';
}

howToUseButton.addEventListener('click', () => {
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
});

closeButton.addEventListener('click', hideModal);

modal.addEventListener('click', (e) => {
    if (e.target === modal) hideModal();
});

function applyPreset(preset) {
    layers = preset.layers.map(layer => ({ ...layer }));
    if (preset.surface) {
        boxColor.value = preset.surface;
        backgroundColor.value = preset.surface;
    }
    updatePreviewBox();
    selectLayer(0);
    updateShadow();
}

function selectLayer(index) {
    selected = index;
    const layer = layers[index];
    layerTitle.textContent = `Layer ${index + 1}`;
    ['x', 'y', 'blur', 'spread', 'opacity'].forEach(field => showField(field));
    colorInput.value = layer.color;
    insetInput.checked = layer.inset;
    renderLayers();
}

// Shows a value in its slider and number field, except in the number field being typed in
function showField(field, source) {
    layerControls.querySelectorAll(`[data-field="${field}"]`).forEach(input => {
        if (input !== source) input.value = layers[selected][field];
    });
}

function renderLayers() {
    layerList.innerHTML = '';
    layers.forEach((layer, index) => {
        const row = document.createElement('div');
        row.className = 'layer';
        row.classList.toggle('active', index === selected);
        row.dataset.index = index;
        row.innerHTML = `
            <button class="select-layer" aria-pressed="${index === selected}">
                <span class="swatch" style="background: ${layer.color}"></span>
                Layer ${index + 1}
            </button>
            <button class="remove-layer" aria-label="Remove layer ${index + 1}">
                <span class="material-icons">close</span>
            </button>`;
        layerList.appendChild(row);
    });
}

function updatePreviewBox() {
    previewBox.style.backgroundColor = boxColor.value;
    previewBox.style.borderRadius = `${radius.value}px`;
    previewArea.style.backgroundColor = backgroundColor.value;
}

function layerToCss({ x, y, blur, spread, opacity, color, inset }) {
    const lengths = [x, y, blur, spread].map(value => value === 0 ? '0' : `${value}px`).join(' ');
    const [red, green, blue] = [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
    const shadowColor = opacity === 100 ? color : `rgba(${red}, ${green}, ${blue}, ${opacity / 100})`;
    return `${inset ? 'inset ' : ''}${lengths} ${shadowColor}`;
}

function updateShadow() {
    const shadows = layers.map(layerToCss);
    const separator = shadows.length > 1 ? '\n        ' : ' ';
    const cssCodeText = `.box {\n    box-shadow:${separator}${shadows.join(',\n        ')};\n}`;
    // Tailwind reads underscores in an arbitrary value as spaces
    const tailwindValue = shadows.join(',').replace(/, /g, ',').replace(/ /g, '_');

    previewBox.style.boxShadow = shadows.join(', ');
    cssCode.textContent = cssCodeText;
    scssCode.textContent = cssToScss(cssCodeText);
    tailwindCode.textContent = `<div class="shadow-[${tailwindValue}]"></div>`;
}
