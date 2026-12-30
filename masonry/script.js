document.addEventListener('DOMContentLoaded', () => {
    const board = document.getElementById('masonryBuilder');
    const preview = document.getElementById('masonry');
    const builderSize = document.getElementById('builderSize');
    const columnsInput = document.getElementById('columns');
    const gapInput = document.getElementById('gap');
    const rowHeightInput = document.getElementById('rowHeight');
    const itemWidthInput = document.getElementById('itemWidth');
    const clearButton = document.getElementById('clear');
    const cssCodeElement = document.getElementById('cssCode');
    const scssCodeElement = document.getElementById('scssCode');
    const htmlCodeElement = document.getElementById('htmlCode');
    const copyCodeButton = document.getElementById('copyCode');
    const snackbar = document.getElementById('snackbar');
    const modal = document.getElementById('instructionsModal');
    const helpButton = document.getElementById('helpButton');
    const closeButtons = document.querySelectorAll('.close-modal');
    const tabButtons = document.querySelectorAll('.tab-button');
    const tabPanes = document.querySelectorAll('.tab-pane');

    const HINT = 'Drag on the board to draw a box';
    const MIN_ROWS = 10;
    const SPARE_ROWS = 4;
    // Sides and corners a box can be resized from. The top right corner has the remove button.
    const RESIZE_EDGES = ['n', 'e', 's', 'w', 'nw', 'sw', 'se'];
    let currentTab = 'css';

    // Each box is { col, row, w, h, hue }, measured in grid cells starting at 0
    let boxes = [];
    // The drag in progress. "moving" is the existing box being moved or resized, if any
    let drag = null;

    // Reads a number input, falling back when it is empty and keeping it in range
    function readNumber(input, fallback) {
        const value = parseInt(input.value);
        if (Number.isNaN(value)) return fallback;
        return Math.min(Number(input.max), Math.max(Number(input.min), value));
    }

    function readSettings() {
        return {
            columns: readNumber(columnsInput, 1),
            gap: readNumber(gapInput, 0),
            rowHeight: readNumber(rowHeightInput, 30),
            itemWidth: readNumber(itemWidthInput, 150)
        };
    }

    // Modal functionality
    function showModal() {
        modal.classList.add('show');
        document.body.style.overflow = 'hidden';
    }

    function hideModal() {
        modal.classList.remove('show');
        document.body.style.overflow = '';
    }

    helpButton.addEventListener('click', showModal);
    closeButtons.forEach(button => button.addEventListener('click', hideModal));

    // Close modal when clicking outside
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            hideModal();
        }
    });

    // Show instructions modal on first visit
    if (!localStorage.getItem('hasVisitedMasonry')) {
        showModal();
        localStorage.setItem('hasVisitedMasonry', 'true');
    }

    /* ---------- Board ---------- */

    function overlaps(a, b) {
        return a.col < b.col + b.w && b.col < a.col + a.w
            && a.row < b.row + b.h && b.row < a.row + a.h;
    }

    function isFree(box, ignored) {
        return boxes.every(other => other === ignored || !overlaps(box, other));
    }

    function boardRows() {
        return Math.max(MIN_ROWS, ...boxes.map(box => box.row + box.h + SPARE_ROWS));
    }

    // Finds the grid cell under the pointer, staying inside the board
    function cellAt(e) {
        const { columns, gap, rowHeight } = readSettings();
        const rect = board.getBoundingClientRect();
        const columnStep = (rect.width + gap) / columns;
        const clamp = (value, max) => Math.min(max, Math.max(0, Math.floor(value)));
        return {
            col: clamp((e.clientX - rect.left) / columnStep, columns - 1),
            row: clamp((e.clientY - rect.top) / (rowHeight + gap), boardRows() - 1)
        };
    }

    board.addEventListener('pointerdown', (e) => {
        if (drag || e.button !== 0 || e.target.closest('.remove-box')) return;
        const cell = cellAt(e);
        const boxElement = e.target.closest('.board-box');
        const moving = boxElement ? boxes[Number(boxElement.dataset.index)] : null;
        const handle = e.target.closest('.resize-handle');

        drag = {
            moving,
            // The edges being resized, such as 'e' or 'se'
            edges: handle ? handle.dataset.edges : '',
            start: cell,
            // Where the box was grabbed, so it does not jump to the pointer
            grab: moving ? { col: cell.col - moving.col, row: cell.row - moving.row } : null,
            box: moving ? { ...moving } : { ...cell, w: 1, h: 1, hue: Math.round(Math.random() * 360) },
            x: e.clientX,
            y: e.clientY,
            moved: false,
            valid: true
        };
        board.style.cursor = getComputedStyle(e.target).cursor;
        board.setPointerCapture(e.pointerId);
    });

    board.addEventListener('pointermove', (e) => {
        if (!drag) return;
        // Ignore tiny movements, so that a click does not create a box
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        drag.moved = true;

        const cell = cellAt(e);
        const { box, start, grab } = drag;
        if (drag.edges) {
            resizeBox(box, drag.moving, drag.edges, cell);
        } else if (drag.moving) {
            box.col = Math.min(readSettings().columns - box.w, Math.max(0, cell.col - grab.col));
            box.row = Math.max(0, cell.row - grab.row);
        } else {
            box.col = Math.min(start.col, cell.col);
            box.row = Math.min(start.row, cell.row);
            box.w = Math.abs(start.col - cell.col) + 1;
            box.h = Math.abs(start.row - cell.row) + 1;
        }
        drag.valid = isFree(box, drag.moving);
        builderSize.textContent = drag.valid
            ? `${drag.edges ? 'Resizing' : drag.moving ? 'Moving' : 'Drawing'} box: ${box.w} x ${box.h}`
            : 'Boxes cannot overlap';
        renderBoard();
    });

    // Moves the chosen edges to a cell and leaves the opposite edges where they are
    function resizeBox(box, original, edges, cell) {
        let left = original.col;
        let top = original.row;
        let right = left + original.w - 1;
        let bottom = top + original.h - 1;
        if (edges.includes('w')) left = Math.min(right, cell.col);
        if (edges.includes('e')) right = Math.max(left, cell.col);
        if (edges.includes('n')) top = Math.min(bottom, cell.row);
        if (edges.includes('s')) bottom = Math.max(top, cell.row);
        Object.assign(box, { col: left, row: top, w: right - left + 1, h: bottom - top + 1 });
    }

    board.addEventListener('pointerup', () => {
        if (!drag) return;
        board.style.cursor = '';
        const { box, moving, moved, valid } = drag;
        drag = null;
        if (moved && valid) {
            if (moving) Object.assign(moving, box);
            else boxes.push(box);
        }
        render();
    });

    board.addEventListener('pointercancel', () => {
        board.style.cursor = '';
        drag = null;
        render();
    });

    board.addEventListener('click', (e) => {
        const button = e.target.closest('.remove-box');
        if (!button) return;
        boxes.splice(Number(button.closest('.board-box').dataset.index), 1);
        render();
    });

    // Keeps every box on the board when the number of columns goes down
    function fitBoxes() {
        const { columns } = readSettings();
        const placed = [];
        [...boxes].sort((a, b) => a.row - b.row || a.col - b.col).forEach(box => {
            box.w = Math.min(box.w, columns);
            box.col = Math.min(box.col, columns - box.w);
            while (placed.some(other => overlaps(box, other))) box.row++;
            placed.push(box);
        });
    }

    /* ---------- Rendering ---------- */

    // The board and the preview use the same grid, so a box looks the same in both
    function applyGrid(element) {
        const { columns, gap, rowHeight } = readSettings();
        element.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
        element.style.gridAutoRows = `${rowHeight}px`;
        element.style.gap = `${gap}px`;
    }

    function createItem(box, label, className) {
        const item = document.createElement('div');
        item.className = className;
        item.textContent = label;
        item.style.gridColumn = `${box.col + 1} / span ${box.w}`;
        item.style.gridRow = `${box.row + 1} / span ${box.h}`;
        item.style.backgroundColor = `hsl(${box.hue}, 70%, 85%)`;
        return item;
    }

    function renderBoard() {
        const { columns } = readSettings();
        const rows = boardRows();
        applyGrid(board);
        board.innerHTML = '';

        // Empty cells that show where boxes snap to
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < columns; col++) {
                const cell = document.createElement('div');
                cell.className = 'board-cell';
                cell.style.gridArea = `${row + 1} / ${col + 1}`;
                board.appendChild(cell);
            }
        }

        boxes.forEach((box, index) => {
            const item = createItem(box, `Item ${index + 1}`, 'masonry-item board-box');
            item.dataset.index = index;
            if (drag && drag.moved && drag.moving === box) item.classList.add('dragging');

            RESIZE_EDGES.forEach(edges => {
                const handle = document.createElement('span');
                handle.className = `resize-handle resize-${edges}`;
                handle.dataset.edges = edges;
                item.appendChild(handle);
            });

            const removeButton = document.createElement('button');
            removeButton.className = 'remove-box';
            removeButton.setAttribute('aria-label', `Remove item ${index + 1}`);
            removeButton.innerHTML = '<span class="material-icons">close</span>';
            item.appendChild(removeButton);
            board.appendChild(item);
        });

        if (drag && drag.moved) {
            const number = drag.moving ? boxes.indexOf(drag.moving) + 1 : boxes.length + 1;
            const ghost = createItem(drag.box, `Item ${number}`, 'masonry-item board-ghost');
            ghost.classList.toggle('invalid', !drag.valid);
            board.appendChild(ghost);
        }
    }

    function render() {
        renderBoard();
        applyGrid(preview);
        preview.innerHTML = '';
        boxes.forEach((box, index) => {
            preview.appendChild(createItem(box, `Item ${index + 1}`, 'masonry-item'));
        });
        if (!boxes.length) {
            preview.innerHTML = '<p class="empty-preview">Your layout will appear here</p>';
        }
        builderSize.textContent = boxes.length ? `${HINT}. Drag a box to move it, or its edges to resize it` : HINT;
        clearButton.disabled = !boxes.length;
        updateCode();
    }

    function updateCode() {
        const { columns, gap, rowHeight, itemWidth } = readSettings();
        const breakpoint = columns * itemWidth + (columns - 1) * gap;

        const itemRules = boxes.map((box, index) => `.masonry-item:nth-child(${index + 1}) {
    grid-column: ${box.col + 1} / span ${box.w};
    grid-row: ${box.row + 1} / span ${box.h};
    background-color: hsl(${box.hue}, 70%, 85%);
}`);

        const cssCode = [`.masonry {
    display: grid;
    grid-template-columns: repeat(${columns}, minmax(0, 1fr));
    grid-auto-rows: ${rowHeight}px;
    gap: ${gap}px;
}`, `.masonry-item {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    overflow: hidden;
}`, ...itemRules, `/* Small screens: fewer columns, items keep their height and fill the gaps */
@media (max-width: ${breakpoint}px) {
    .masonry {
        grid-template-columns: repeat(auto-fill, minmax(min(100%, ${itemWidth}px), 1fr));
        grid-auto-flow: dense;
    }

    .masonry .masonry-item {
        grid-column: auto;
        grid-row-start: auto;
    }
}`].join('\n\n');

        const htmlItems = boxes.map((box, index) => `    <div class="masonry-item">Item ${index + 1}</div>\n`);

        cssCodeElement.textContent = cssCode;
        scssCodeElement.textContent = cssToScss(cssCode);
        htmlCodeElement.textContent = `<div class="masonry">\n${htmlItems.join('')}</div>`;
    }

    // Tab functionality
    tabButtons.forEach(button => {
        button.addEventListener('click', () => {
            const tab = button.dataset.tab;
            switchTab(tab);
        });
    });

    function switchTab(tab) {
        currentTab = tab;

        // Update buttons
        tabButtons.forEach(button => {
            button.classList.toggle('active', button.dataset.tab === tab);
        });

        // Update panes
        tabPanes.forEach(pane => {
            pane.classList.toggle('active', pane.id === `${tab}Tab`);
        });
    }

    function copyToClipboard() {
        const codeElement = { css: cssCodeElement, scss: scssCodeElement, html: htmlCodeElement }[currentTab];
        const code = codeElement.textContent;

        navigator.clipboard.writeText(code).then(() => {
            showSnackbar();
        });
    }

    function showSnackbar() {
        snackbar.textContent = `${currentTab.toUpperCase()} code copied to clipboard!`;
        snackbar.classList.add('show');
        setTimeout(() => {
            snackbar.classList.remove('show');
        }, 3000);
    }

    // Add ripple effect to buttons
    const buttons = document.querySelectorAll('button');
    buttons.forEach(button => {
        button.addEventListener('click', createRipple);
    });

    function createRipple(event) {
        const button = event.currentTarget;
        const ripple = document.createElement('span');
        const rect = button.getBoundingClientRect();

        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        ripple.className = 'ripple';
        ripple.style.left = `${x}px`;
        ripple.style.top = `${y}px`;

        button.appendChild(ripple);

        ripple.addEventListener('animationend', () => {
            ripple.remove();
        });
    }

    // Event listeners
    clearButton.addEventListener('click', () => {
        boxes = [];
        render();
    });
    copyCodeButton.addEventListener('click', copyToClipboard);
    [gapInput, rowHeightInput, itemWidthInput].forEach(input => input.addEventListener('input', render));
    columnsInput.addEventListener('input', () => {
        // Wait for a number, so clearing the field to retype it does not squash the boxes
        if (!columnsInput.value) return;
        fitBoxes();
        render();
    });

    render();
});
