
// Drag and Drop Handlers
function handleDragStart(e, key, summary) {
    e.dataTransfer.setData('text/plain', JSON.stringify({ key, summary }));
    e.dataTransfer.effectAllowed = 'copy';
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    e.currentTarget.classList.add('drag-over');
}

function handleDragLeave(e) {
    e.currentTarget.classList.remove('drag-over');
}

function handleDrop(e, dateStr) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');

    try {
        const data = JSON.parse(e.dataTransfer.getData('text/plain'));
        if (data && data.key) {
            // Open modal with pre-filled data
            openWorklogModal(dateStr);
            selectIssue(data.key, data.summary);
        }
    } catch (error) {
        console.error('Drop error:', error);
    }
}
