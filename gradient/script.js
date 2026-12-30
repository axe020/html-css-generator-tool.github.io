// DOM Elements
const gradientType = document.getElementById('gradientType');
const angle = document.getElementById('angle');
const angleValue = document.getElementById('angleValue');
const angleControl = document.getElementById('angleControl');
const colorStops = document.getElementById('colorStops');
const addColorBtn = document.getElementById('addColor');
const gradientPreview = document.getElementById('gradientPreview');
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

// State
let activeTab = 'css';

// Initial setup
updateGradient();

// Event listeners
gradientType.addEventListener('change', () => {
    angleControl.style.display = gradientType.value === 'linear' ? 'block' : 'none';
    updateGradient();
});

angle.addEventListener('input', () => {
    angleValue.textContent = `${angle.value}°`;
    updateGradient();
});

addColorBtn.addEventListener('click', () => {
    addColorStop();
    updateGradient();
});

colorStops.addEventListener('input', (e) => {
    if (e.target.type === 'color' || e.target.type === 'number') {
        updateGradient();
    }
});

colorStops.addEventListener('click', (e) => {
    if (!e.target.closest('.remove-color')) return;
    if (colorStops.children.length <= 2) {
        showSnackbar('A gradient needs at least two colors');
        return;
    }
    e.target.closest('.color-stop').remove();
    updateGradient();
});

// Tab switching
tabButtons.forEach(button => {
    button.addEventListener('click', () => {
        activeTab = button.dataset.tab;
        
        // Update active states
        tabButtons.forEach(btn => btn.classList.remove('active'));
        codePanes.forEach(pane => pane.classList.remove('active'));
        
        button.classList.add('active');
        document.getElementById(`${activeTab}Code`).classList.add('active');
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
howToUseButton.addEventListener('click', () => {
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
});

closeButton.addEventListener('click', () => {
    modal.classList.remove('show');
    document.body.style.overflow = '';
});

modal.addEventListener('click', (e) => {
    if (e.target === modal) {
        modal.classList.remove('show');
        document.body.style.overflow = '';
    }
});

function addColorStop() {
    const colorStop = document.createElement('div');
    colorStop.className = 'color-stop';
    
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = getRandomColor();
    
    const positionInput = document.createElement('input');
    positionInput.type = 'number';
    positionInput.className = 'stop-position';
    positionInput.min = 0;
    positionInput.max = 100;
    positionInput.value = 50;
    
    const removeButton = document.createElement('button');
    removeButton.className = 'remove-color';
    removeButton.innerHTML = '<span class="material-icons">close</span>';
    
    colorStop.appendChild(colorInput);
    colorStop.appendChild(positionInput);
    colorStop.appendChild(removeButton);
    colorStops.appendChild(colorStop);
}

function getRandomColor() {
    const letters = '0123456789ABCDEF';
    let color = '#';
    for (let i = 0; i < 6; i++) {
        color += letters[Math.floor(Math.random() * 16)];
    }
    return color;
}

function updateGradient() {
    const type = gradientType.value;
    // Browsers need stops in order of position, whatever order they were added in
    const stops = Array.from(colorStops.children).map(stop => {
        const position = parseFloat(stop.querySelector('input[type="number"]').value) || 0;
        return {
            color: stop.querySelector('input[type="color"]').value,
            position: Math.min(100, Math.max(0, position))
        };
    }).sort((a, b) => a.position - b.position)
        .map(stop => `${stop.color} ${stop.position}%`);

    const shape = { linear: `${angle.value}deg, `, radial: 'circle, ', conic: '' }[type];
    const gradient = `${type}-gradient(${shape}${stops.join(', ')})`;
    const cssCodeText = `.gradient {\n    background: ${gradient};\n}`;
    // An arbitrary value keeps the angle and every color stop, and works in Tailwind 3 and 4
    const tailwindCodeText = `<div class="bg-[${gradient.replace(/, /g, ',').replace(/ /g, '_')}]"></div>`;

    gradientPreview.style.background = gradient;
    cssCode.textContent = cssCodeText;
    scssCode.textContent = cssToScss(cssCodeText);
    tailwindCode.textContent = tailwindCodeText;
} 