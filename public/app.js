// State
let currentWeekStart = getMonday(new Date());
let worklogs = [];
let issues = [];
let selectedIssue = null;
let currentUser = null;
let editingWorklog = null;
let jiraBaseUrl = ''; // Will be fetched from backend

// Initialize app
document.addEventListener('DOMContentLoaded', async () => {
    await loadConfig(); // Load config first
    await loadCurrentUser();
    await loadWorklogs();
    setupEventListeners();
    setTodayDate();

    // Set default JQL and search
    const defaultJql = 'status in (Open, "In Progress", Review, Submitted) AND resolution in (Unresolved, Fixed) AND assignee in (currentUser()) ORDER BY updated DESC';
    document.getElementById('jqlInput').value = defaultJql;
    handleJqlSearch();
});

// Setup event listeners
function setupEventListeners() {
    document.getElementById('prevWeek').addEventListener('click', () => {
        currentWeekStart = new Date(currentWeekStart.getTime() - 7 * 24 * 60 * 60 * 1000);
        loadWorklogs();
    });

    document.getElementById('nextWeek').addEventListener('click', () => {
        currentWeekStart = new Date(currentWeekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
        loadWorklogs();
    });

    document.getElementById('todayBtn').addEventListener('click', () => {
        currentWeekStart = getMonday(new Date());
        loadWorklogs();
    });

    document.getElementById('addWorklogBtn').addEventListener('click', () => {
        openWorklogModal();
    });

    document.getElementById('closeModal').addEventListener('click', closeWorklogModal);
    document.getElementById('cancelBtn').addEventListener('click', closeWorklogModal);

    document.getElementById('worklogModal').addEventListener('click', (e) => {
        if (e.target.id === 'worklogModal') {
            closeWorklogModal();
        }
    });

    document.getElementById('worklogForm').addEventListener('submit', handleWorklogSubmit);

    // Issue search autocomplete
    const issueSearch = document.getElementById('issueSearch');
    issueSearch.addEventListener('input', debounce(handleIssueSearch, 300));
    issueSearch.addEventListener('focus', () => {
        if (issues.length > 0) {
            document.getElementById('autocompleteResults').classList.add('active');
        }
    });

    // JQL query functionality
    document.getElementById('searchJqlBtn').addEventListener('click', handleJqlSearch);
    document.getElementById('clearJqlBtn').addEventListener('click', clearJqlResults);

    // Allow Enter key to search
    document.getElementById('jqlInput').addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'Enter') {
            handleJqlSearch();
        }
    });
}

// Load current user
async function loadCurrentUser() {
    try {
        const response = await fetch('/api/user/current');
        const data = await response.json();
        currentUser = data;

        document.getElementById('userName').textContent = data.name;
        const initials = data.name.split(' ').map(n => n[0]).join('').toUpperCase();
        document.getElementById('userAvatar').textContent = initials;
    } catch (error) {
        console.error('Failed to load user:', error);
        showToast('Kullanıcı bilgileri yüklenemedi', 'error');
    }
}

// Load worklogs
async function loadWorklogs() {
    try {
        document.getElementById('loadingState').style.display = 'flex';
        document.getElementById('weekView').style.display = 'none';
        document.getElementById('emptyState').style.display = 'none';

        const startDate = formatDate(currentWeekStart);
        const endDate = formatDate(getSunday(currentWeekStart));

        const response = await fetch(`/api/worklogs?startDate=${startDate}&endDate=${endDate}`);
        const data = await response.json();

        worklogs = data.worklogs || [];

        renderWeekView();
        updateSummary();
        updateWeekDisplay();

        document.getElementById('loadingState').style.display = 'none';

        document.getElementById('loadingState').style.display = 'none';
        document.getElementById('weekView').style.display = 'grid';
        document.getElementById('emptyState').style.display = 'none';
    } catch (error) {
        console.error('Failed to load worklogs:', error);
        showToast('Worklog\'lar yüklenemedi', 'error');
        document.getElementById('loadingState').style.display = 'none';
    }
}

// Render week view
function renderWeekView() {
    const weekView = document.getElementById('weekView');
    weekView.innerHTML = '';

    const days = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'];

    // Only show Monday to Friday (5 days)
    for (let i = 0; i < 5; i++) {
        const date = new Date(currentWeekStart.getTime() + i * 24 * 60 * 60 * 1000);
        const dateStr = formatDate(date);
        const dayWorklogs = worklogs.filter(wl => wl.date === dateStr);
        const totalSeconds = dayWorklogs.reduce((sum, wl) => sum + wl.timeSpentSeconds, 0);

        const isToday = formatDate(new Date()) === dateStr;

        const dayCard = document.createElement('div');
        dayCard.className = `day-card ${isToday ? 'today' : ''}`;
        dayCard.setAttribute('ondragover', 'handleDragOver(event)');
        dayCard.setAttribute('ondragleave', 'handleDragLeave(event)');
        dayCard.setAttribute('ondrop', `handleDrop(event, '${dateStr}')`);

        dayCard.innerHTML = `
      <div class="day-header">
        <div>
          <div class="day-name">${days[i]}</div>
          <div class="day-date">${date.getDate()}</div>
        </div>
        <div class="day-total">${formatSeconds(totalSeconds)}</div>
      </div>
      <div class="day-worklogs" id="day-${i}">
        ${dayWorklogs.map(wl => renderWorklogItem(wl)).join('')}
      </div>
      <button class="add-time-btn" onclick="openWorklogModal('${dateStr}')">
        + Ekle
      </button>
    `;

        weekView.appendChild(dayCard);
    }
}

// Load app config
async function loadConfig() {
    try {
        const response = await fetch('/api/config');
        const data = await response.json();
        jiraBaseUrl = data.jiraUrl;
    } catch (error) {
        console.error('Failed to load config:', error);
        jiraBaseUrl = ''; // Fallback
    }
}

// Render worklog item
function renderWorklogItem(worklog) {
    const jiraUrl = `${jiraBaseUrl}/browse/${worklog.issueKey}`;

    return `
    <div class="worklog-item" onclick="event.target.classList.contains('jira-link-btn') ? null : openEditWorklog('${worklog.id}', '${worklog.issueKey}')">
      <div class="worklog-issue">
        <span class="issue-key">${worklog.issueKey}</span>
        <span class="worklog-time">${worklog.timeSpent}</span>
        <a href="${jiraUrl}" target="_blank" class="jira-link-btn" title="Jira'da Aç" onclick="event.stopPropagation()">
          🔗
        </a>
      </div>
      <div class="worklog-summary">${worklog.issueSummary}</div>
      ${worklog.comment ? `<div class="worklog-summary" style="font-size: 0.75rem; color: var(--gray-600);">${worklog.comment}</div>` : ''}
    </div>
  `;
}

// Open worklog modal
function openWorklogModal(date = null) {
    editingWorklog = null;
    selectedIssue = null;

    document.getElementById('modalTitle').textContent = 'Worklog Ekle';
    document.getElementById('worklogForm').reset();
    document.getElementById('editWorklogId').value = '';
    document.getElementById('editIssueKey').value = '';

    if (date) {
        document.getElementById('workDate').value = date;
    } else {
        setTodayDate();
    }

    document.getElementById('worklogModal').classList.add('active');
    document.getElementById('issueSearch').focus();
}

// Open edit worklog modal
window.openEditWorklog = async function (worklogId, issueKey) {
    const worklog = worklogs.find(wl => wl.id === worklogId && wl.issueKey === issueKey);
    if (!worklog) return;

    editingWorklog = worklog;
    selectedIssue = { key: issueKey, summary: worklog.issueSummary };

    document.getElementById('modalTitle').textContent = 'Worklog Düzenle';
    document.getElementById('editWorklogId').value = worklogId;
    document.getElementById('editIssueKey').value = issueKey;
    document.getElementById('issueSearch').value = `${issueKey} - ${worklog.issueSummary}`;
    document.getElementById('timeSpent').value = worklog.timeSpent;
    document.getElementById('workDate').value = worklog.date;
    document.getElementById('workComment').value = worklog.comment || '';

    // Add delete button
    const formActions = document.querySelector('.form-actions');
    if (!document.getElementById('deleteBtn')) {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'btn btn-danger';
        deleteBtn.id = 'deleteBtn';
        deleteBtn.textContent = 'Sil';
        deleteBtn.onclick = handleDeleteWorklog;
        formActions.insertBefore(deleteBtn, formActions.firstChild);
    }

    document.getElementById('worklogModal').classList.add('active');
};

// Close worklog modal
function closeWorklogModal() {
    document.getElementById('worklogModal').classList.remove('active');
    document.getElementById('autocompleteResults').classList.remove('active');

    const deleteBtn = document.getElementById('deleteBtn');
    if (deleteBtn) deleteBtn.remove();

    editingWorklog = null;
    selectedIssue = null;
}

// Handle worklog submit
async function handleWorklogSubmit(e) {
    e.preventDefault();

    const worklogId = document.getElementById('editWorklogId').value;
    const issueKey = selectedIssue?.key || document.getElementById('editIssueKey').value;
    const timeSpent = document.getElementById('timeSpent').value.trim();
    const workDate = document.getElementById('workDate').value;
    const comment = document.getElementById('workComment').value.trim();

    if (!issueKey) {
        showToast('Lütfen bir issue seçin', 'error');
        return;
    }

    // Create ISO datetime string
    const startedDateTime = new Date(workDate + 'T12:00:00').toISOString();

    const payload = {
        issueKey,
        timeSpent,
        started: startedDateTime,
        comment: comment || undefined
    };

    try {
        document.getElementById('submitBtn').disabled = true;
        document.getElementById('submitBtn').textContent = 'Kaydediliyor...';

        let response;
        if (worklogId) {
            // Update existing worklog
            response = await fetch(`/api/worklogs/${issueKey}/${worklogId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
        } else {
            // Create new worklog
            response = await fetch('/api/worklogs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
        }

        const data = await response.json();

        if (response.ok) {
            showToast(worklogId ? 'Worklog güncellendi' : 'Worklog eklendi', 'success');
            closeWorklogModal();
            await loadWorklogs();
        } else {
            showToast(data.error || 'İşlem başarısız', 'error');
        }
    } catch (error) {
        console.error('Failed to save worklog:', error);
        showToast('Bir hata oluştu', 'error');
    } finally {
        document.getElementById('submitBtn').disabled = false;
        document.getElementById('submitBtn').textContent = 'Kaydet';
    }
}

// Handle delete worklog
async function handleDeleteWorklog() {
    if (!confirm('Bu worklog kaydını silmek istediğinizden emin misiniz?')) {
        return;
    }

    const worklogId = document.getElementById('editWorklogId').value;
    const issueKey = document.getElementById('editIssueKey').value;

    try {
        const response = await fetch(`/api/worklogs/${issueKey}/${worklogId}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            showToast('Worklog silindi', 'success');
            closeWorklogModal();
            await loadWorklogs();
        } else {
            showToast('Silme işlemi başarısız', 'error');
        }
    } catch (error) {
        console.error('Failed to delete worklog:', error);
        showToast('Bir hata oluştu', 'error');
    }
}

// Handle issue search
async function handleIssueSearch(e) {
    const query = e.target.value.trim();

    if (query.length < 2) {
        document.getElementById('autocompleteResults').classList.remove('active');
        return;
    }

    try {
        const response = await fetch(`/api/issues/search?q=${encodeURIComponent(query)}`);
        const data = await response.json();

        issues = data.issues || [];
        renderAutocomplete();
    } catch (error) {
        console.error('Failed to search issues:', error);
    }
}

// Render autocomplete results
function renderAutocomplete() {
    const resultsContainer = document.getElementById('autocompleteResults');

    if (issues.length === 0) {
        resultsContainer.classList.remove('active');
        return;
    }

    resultsContainer.innerHTML = issues.map(issue => `
    <div class="autocomplete-item" onclick="selectIssue('${issue.key}', '${escapeHtml(issue.summary)}')">
      <span class="autocomplete-item-key">${issue.key}</span>
      <span class="autocomplete-item-summary">${issue.summary}</span>
    </div>
  `).join('');

    resultsContainer.classList.add('active');
}

// Select issue
window.selectIssue = function (key, summary) {
    selectedIssue = { key, summary };
    document.getElementById('issueSearch').value = `${key} - ${summary}`;
    document.getElementById('autocompleteResults').classList.remove('active');
};

// Update summary
function updateSummary() {
    const today = formatDate(new Date());
    const todayWorklogs = worklogs.filter(wl => wl.date === today);
    const todaySeconds = todayWorklogs.reduce((sum, wl) => sum + wl.timeSpentSeconds, 0);

    const weekSeconds = worklogs.reduce((sum, wl) => sum + wl.timeSpentSeconds, 0);

    const daysWorked = new Set(worklogs.map(wl => wl.date)).size;

    document.getElementById('todayTotal').textContent = formatSeconds(todaySeconds);
    document.getElementById('weekTotal').textContent = formatSeconds(weekSeconds);
    document.getElementById('daysWorked').textContent = daysWorked;
}

// Update week display
function updateWeekDisplay() {
    const startDate = formatDateDisplay(currentWeekStart);
    const friday = new Date(currentWeekStart.getTime() + 4 * 24 * 60 * 60 * 1000);
    const endDate = formatDateDisplay(friday);
    document.getElementById('weekDisplay').textContent = `${startDate} - ${endDate}`;
}

// Utility functions
function getMonday(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(d.setDate(diff));
}

function getSunday(date) {
    const monday = getMonday(date);
    return new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);
}

function formatDate(date) {
    return date.toISOString().split('T')[0];
}

function formatDateDisplay(date) {
    return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function formatSeconds(seconds) {
    if (seconds === 0) return '0h';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (minutes === 0) return `${hours}h`;
    return `${hours}h ${minutes}m`;
}

function setTodayDate() {
    document.getElementById('workDate').value = formatDate(new Date());
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Toast notifications
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    document.getElementById('toastContainer').appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// Handle JQL search
async function handleJqlSearch() {
    const jqlQuery = document.getElementById('jqlInput').value.trim();

    if (!jqlQuery) {
        showToast('Lütfen bir JQL sorgusu girin', 'error');
        return;
    }

    const resultsContainer = document.getElementById('jqlResults');
    resultsContainer.innerHTML = '<div class="loading-results"><div class="spinner"></div></div>';

    try {
        const response = await fetch(`/api/issues/jql?jql=${encodeURIComponent(jqlQuery)}`);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'JQL sorgusu başarısız');
        }

        const issues = data.issues || [];

        if (issues.length === 0) {
            resultsContainer.innerHTML = '<div class="empty-results">Sonuç bulunamadı</div>';
            return;
        }

        resultsContainer.innerHTML = issues.map(issue => `
            <div class="jql-issue-card" draggable="true" ondragstart="handleDragStart(event, '${issue.key}', '${escapeHtml(issue.summary)}')">
                <div class="jql-issue-header">
                    <span class="jql-issue-key">${issue.key}</span>
                    <a href="${jiraBaseUrl}/browse/${issue.key}" 
                       target="_blank" 
                       class="jql-link-btn" 
                       title="Jira'da Aç"
                       onclick="event.stopPropagation()">
                        🔗
                    </a>
                </div>
                <div class="jql-issue-summary">${issue.summary}</div>
                <div class="jql-issue-meta">
                    <span class="jql-status">${issue.status}</span>
                    ${issue.project ? `<span class="jql-project">${issue.project}</span>` : ''}
                </div>
            </div>
        `).join('');

        showToast(`${issues.length} issue bulundu`, 'success');
    } catch (error) {
        console.error('JQL search error:', error);
        resultsContainer.innerHTML = `<div class="empty-results error">❌ ${error.message}</div>`;
        showToast('JQL sorgusu başarısız: ' + error.message, 'error');
    }
}

// Clear JQL results
function clearJqlResults() {
    document.getElementById('jqlInput').value = '';
    document.getElementById('jqlResults').innerHTML = '<div class="empty-results">JQL sorgusu girin</div>';
}

// Drag and Drop Handlers
window.handleDragStart = function (e, key, summary) {
    e.dataTransfer.setData('text/plain', JSON.stringify({ key, summary }));
    e.dataTransfer.effectAllowed = 'copy';
};

window.handleDragOver = function (e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    e.currentTarget.classList.add('drag-over');
};

window.handleDragLeave = function (e) {
    e.currentTarget.classList.remove('drag-over');
};

window.handleDrop = function (e, dateStr) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');

    try {
        const data = JSON.parse(e.dataTransfer.getData('text/plain'));
        if (data && data.key) {
            // Open modal with pre-filled data
            openWorklogModal(dateStr);
            // Wait for modal to open then set values
            setTimeout(() => {
                selectIssue(data.key, data.summary);
            }, 100);
        }
    } catch (error) {
        console.error('Drop error:', error);
    }
};
