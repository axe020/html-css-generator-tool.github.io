// Code tabs, copying, the help window and number fields, shared by the newer generators.
// Load it before the tool's own script.js, on pages that use generator.css.

const LANGUAGE_NAMES = { css: 'CSS', scss: 'SCSS', tailwind: 'Tailwind' };
const snackbar = document.getElementById('snackbar');
let snackbarTimer;

function showSnackbar(message) {
    clearTimeout(snackbarTimer);
    snackbar.textContent = message;
    snackbar.className = 'show';
    snackbarTimer = setTimeout(() => snackbar.className = '', 3000);
}

function copyText(text, message) {
    navigator.clipboard.writeText(text).then(() => showSnackbar(message));
}

/** Shows the generated code, given as { css, scss, tailwind } */
function setCode(code) {
    Object.keys(code).forEach(language => {
        document.querySelector(`#${language}Code code`).textContent = code[language];
    });
}

/**
 * Connects the sliders and number fields in a container to a state object.
 * Each input names its property in data-field. onChange receives the property that changed.
 * Returns a function that shows the current state in the inputs.
 */
function bindFields(container, getState, onChange) {
    const inputs = [...container.querySelectorAll('[data-field]')];

    // Leaves out the input being typed in, so that the text does not change while typing
    function show(source) {
        inputs.forEach(input => {
            if (input !== source) input.value = getState()[input.dataset.field];
        });
    }

    container.addEventListener('input', (e) => {
        const field = e.target.dataset.field;
        const value = parseInt(e.target.value);
        if (!field || Number.isNaN(value)) return;
        getState()[field] = Math.min(Number(e.target.max), Math.max(Number(e.target.min), value));
        onChange(field);
        show(e.target);
    });

    // Puts the value in use back into a number field that was left empty or out of range
    container.addEventListener('change', (e) => {
        if (e.target.dataset.field) show();
    });

    return () => show();
}

// Remembers that this tool was opened, so the home page can hide its "New" badge
try {
    const tool = location.pathname.replace(/\/(index\.html)?$/, '').split('/').pop();
    localStorage.setItem(`opened:${tool}`, 'true');
} catch {
    // Storage is blocked in this browser, so the badge stays
}

// Code tabs
const tabButtons = document.querySelectorAll('.tab-button');
tabButtons.forEach(button => {
    button.addEventListener('click', () => {
        tabButtons.forEach(other => other.classList.toggle('active', other === button));
        document.querySelectorAll('.code-pane').forEach(pane => {
            pane.classList.toggle('active', pane.id === `${button.dataset.tab}Code`);
        });
    });
});

document.getElementById('copyCode').addEventListener('click', () => {
    const language = document.querySelector('.tab-button.active').dataset.tab;
    copyText(document.querySelector(`#${language}Code code`).textContent,
        `${LANGUAGE_NAMES[language]} code copied to clipboard!`);
});

// Help window
const modal = document.getElementById('modal');

function toggleModal(open) {
    modal.classList.toggle('show', open);
    document.body.style.overflow = open ? 'hidden' : '';
}

document.getElementById('howToUse').addEventListener('click', () => toggleModal(true));
document.querySelector('.close-button').addEventListener('click', () => toggleModal(false));
modal.addEventListener('click', (e) => {
    if (e.target === modal) toggleModal(false);
});
