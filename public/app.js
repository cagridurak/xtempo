// State
let currentWeekStart = getMonday(new Date());
let worklogs = [];
let issues = [];
let selectedIssue = null;
let currentUser = null;
let editingWorklog = null;
let jiraBaseUrl = ''; // Will be fetched from backend
let savedFilters = []; // Saved JQL filters

// Initialize app
document.addEventListener('DOMContentLoaded', async () => {
    await loadConfig(); // Load config first
    await loadCurrentUser();
    await loadWorklogs();
    await loadWeeklyChart(); // Load 5-week chart data
    setupEventListeners();
    setTodayDate();

    // Set default JQL and search
    const defaultJql = 'status in (Open, "In Progress", Review, Submitted) AND resolution in (Unresolved, Fixed) AND assignee in (currentUser()) ORDER BY updated DESC';
    document.getElementById('jqlInput').value = defaultJql;
    handleJqlSearch();

    // Initialize Lucide icons
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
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

    // Worklog modal handlers
    document.getElementById('worklogForm').addEventListener('submit', handleWorklogSubmit);
    document.getElementById('cancelWorklog').addEventListener('click', closeWorklogModal);
    document.getElementById('closeModal').addEventListener('click', closeWorklogModal);

    // Period mode toggle
    document.getElementById('periodMode').addEventListener('change', handlePeriodModeToggle);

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
    document.getElementById('saveFilterBtn').addEventListener('click', saveCurrentFilter);

    // Allow Enter key to search
    document.getElementById('jqlInput').addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'Enter') {
            handleJqlSearch();
        }
    });

    // Load saved filters
    loadSavedFilters();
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

    // Initialize icons after rendering
    setTimeout(() => {
        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    }, 100);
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
          <i data-lucide="external-link" style="width: 14px; height: 14px;"></i>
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

    const periodCheckbox = document.getElementById('periodMode');
    periodCheckbox.checked = false;
    handlePeriodModeToggle({ target: periodCheckbox });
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
    document.getElementById('comment').value = worklog.comment || '';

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

// Handle worklog form submit
async function handleWorklogSubmit(e) {
    e.preventDefault();

    const worklogId = document.getElementById('editWorklogId').value;
    const issueKey = selectedIssue?.key || document.getElementById('editIssueKey').value;
    const timeSpent = document.getElementById('timeSpent').value.trim();
    const workDate = document.getElementById('workDate').value;
    const comment = document.getElementById('workComment').value.trim();
    const isPeriodMode = document.getElementById('periodMode').checked;

    if (!issueKey) {
        showToast('Lütfen bir issue seçin', 'error');
        return;
    }

    if (!timeSpent || !workDate) {
        showToast('Lütfen tüm gerekli alanları doldurun', 'error');
        return;
    }

    try {
        document.getElementById('submitBtn').disabled = true;
        document.getElementById('submitBtn').textContent = 'Kaydediliyor...';

        // Create new worklog
        response = await fetch('/api/worklogs', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                issueKey: selectedIssue.key,
                timeSpent,
                started: workDate,
                comment
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Worklog eklenemedi');
        }

        showToast('Worklog başarıyla eklendi', 'success');
        closeWorklogModal();
        await loadWorklogs();
    }
    catch (error) {
        console.error('Worklog submit error:', error);
        showToast('Hata: ' + error.message, 'error');
    } finally {
        document.getElementById('submitBtn').disabled = false;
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
    const weekEnd = new Date(currentWeekStart);
    weekEnd.setDate(currentWeekStart.getDate() + 6);

    const options = { day: 'numeric', month: 'long', year: 'numeric' };
    const startStr = currentWeekStart.toLocaleDateString('tr-TR', options);
    const endStr = weekEnd.toLocaleDateString('tr-TR', options);

    // Calculate week number
    const weekNum = getWeekNumber(currentWeekStart);

    document.getElementById('weekDisplay').textContent = `${startStr} - ${endStr} (W${weekNum})`;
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

        resultsContainer.innerHTML = issues.map(issue => {
            // Assignee HTML
            let assigneeHtml = '';
            if (issue.assignee && issue.assignee.name) {
                if (issue.assignee.avatarUrl) {
                    assigneeHtml = `
                        <div class="jql-assignee">
                            <img src="${issue.assignee.avatarUrl}" alt="${escapeHtml(issue.assignee.name)}" class="jql-assignee-avatar" onerror="this.style.display='none'" />
                            <span class="jql-assignee-name">${escapeHtml(issue.assignee.name)}</span>
                        </div>
                    `;
                } else {
                    const initials = issue.assignee.name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
                    assigneeHtml = `
                        <div class="jql-assignee">
                            <div class="jql-assignee-initials">${initials}</div>
                            <span class="jql-assignee-name">${escapeHtml(issue.assignee.name)}</span>
                        </div>
                    `;
                }
            } else {
                assigneeHtml = `
                    <div class="jql-assignee">
                        <span class="jql-assignee-unassigned">Atanmamış</span>
                    </div>
                `;
            }

            // Worklog hours badge
            const totalHours = issue.totalHours || 0;
            const formattedHours = totalHours === 0 ? '0h' : (totalHours < 1 ? `${Math.round(totalHours * 60)}m` : `${totalHours.toFixed(1)}h`);
            const worklogBadgeClass = totalHours === 0 ? 'worklog-count-badge worklog-count-badge-zero' : 'worklog-count-badge';
            const worklogBadge = `<span class="${worklogBadgeClass}" title="Toplam Worklog Süresi"><i data-lucide="clock" style="width: 12px; height: 12px;"></i> ${formattedHours}</span>`;

            return `
                <div class="jql-issue-card" draggable="true" ondragstart="handleDragStart(event, '${issue.key}', '${escapeHtml(issue.summary)}')">
                    <div class="jql-issue-header">
                        <span class="jql-issue-key">${issue.key}</span>
                        <div style="display: flex; gap: 0.5rem; align-items: center;">
                            ${worklogBadge}
                            <a href="${jiraBaseUrl}/browse/${issue.key}" 
                               target="_blank" 
                               class="jql-link-btn" 
                               title="Jira'da Aç"
                               onclick="event.stopPropagation()">
                                <i data-lucide="external-link" style="width: 14px; height: 14px;"></i>
                            </a>
                        </div>
                    </div>
                    <div class="jql-issue-summary">${escapeHtml(issue.summary)}</div>
                    <div class="jql-issue-meta">
                        <span class="jql-status">${escapeHtml(issue.status)}</span>
                        ${issue.project ? `<span class="jql-project">${escapeHtml(issue.project)}</span>` : ''}
                    </div>
                    ${assigneeHtml}
                </div>
            `;
        }).join('');

        // Re-initialize icons after rendering
        setTimeout(() => {
            if (typeof lucide !== 'undefined') {
                lucide.createIcons();
            }
        }, 100);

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

// Saved Filters Functions
function loadSavedFilters() {
    try {
        const stored = localStorage.getItem('jqlSavedFilters');
        savedFilters = stored ? JSON.parse(stored) : [];
        renderSavedFilters();
    } catch (error) {
        console.error('Failed to load saved filters:', error);
        savedFilters = [];
    }
}

function renderSavedFilters() {
    const container = document.getElementById('savedFiltersScroll');

    if (savedFilters.length === 0) {
        container.innerHTML = '<div style="color: var(--gray-500); font-size: 0.8rem; padding: 0.5rem;">Henüz kayıtlı filtre yok</div>';
        return;
    }

    container.innerHTML = savedFilters.map((filter, index) => `
        <div class="filter-btn" onclick="applySavedFilter(${index})">
            <span>${filter.name}</span>
            <span class="filter-btn-delete" onclick="event.stopPropagation(); deleteFilter(${index})" title="Sil">×</span>
        </div>
    `).join('');
}

function saveCurrentFilter() {
    const jqlQuery = document.getElementById('jqlInput').value.trim();

    if (!jqlQuery) {
        showToast('Lütfen bir JQL sorgusu girin', 'error');
        return;
    }

    const filterName = prompt('Filtre adı:');
    if (!filterName) return;

    // Check if filter already exists
    const existingIndex = savedFilters.findIndex(f => f.name === filterName);
    if (existingIndex !== -1) {
        if (!confirm('Bu isimde bir filtre zaten var. Üzerine yazılsın mı?')) {
            return;
        }
        savedFilters[existingIndex] = { name: filterName, jql: jqlQuery };
    } else {
        savedFilters.push({ name: filterName, jql: jqlQuery });
    }

    // Save to localStorage
    try {
        localStorage.setItem('jqlSavedFilters', JSON.stringify(savedFilters));
        renderSavedFilters();
        showToast('Filtre kaydedildi', 'success');
    } catch (error) {
        console.error('Failed to save filter:', error);
        showToast('Filtre kaydedilemedi', 'error');
    }
}

window.deleteFilter = function (index) {
    if (!confirm('Bu filtreyi silmek istediğinizden emin misiniz?')) {
        return;
    }

    savedFilters.splice(index, 1);

    try {
        localStorage.setItem('jqlSavedFilters', JSON.stringify(savedFilters));
        renderSavedFilters();
        showToast('Filtre silindi', 'success');
    } catch (error) {
        console.error('Failed to delete filter:', error);
        showToast('Filtre silinemedi', 'error');
    }
};

window.applySavedFilter = function (index) {
    const filter = savedFilters[index];
    if (!filter) return;

    document.getElementById('jqlInput').value = filter.jql;
    handleJqlSearch();
};

// Weekly Chart Functions
async function loadWeeklyChart() {
    try {
        const chartContainer = document.getElementById('weeklyChart');
        chartContainer.innerHTML = '<div class="loading-results"><div class="spinner"></div></div>';

        // Calculate last 5 weeks
        const weeks = [];
        for (let i = 4; i >= 0; i--) {
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - (i * 7));
            const monday = getMonday(weekStart);
            const sunday = getSunday(monday);

            weeks.push({
                start: formatDate(monday),
                end: formatDate(sunday),
                label: i === 0 ? 'Bu Hafta' : `${monday.getDate()}/${monday.getMonth() + 1}`
            });
        }

        // Fetch worklogs for each week
        const weeklyData = await Promise.all(
            weeks.map(async (week) => {
                try {
                    const response = await fetch(`/api/worklogs?startDate=${week.start}&endDate=${week.end}`);
                    const data = await response.json();
                    const totalSeconds = (data.worklogs || []).reduce((sum, wl) => sum + wl.timeSpentSeconds, 0);
                    const totalHours = totalSeconds / 3600;

                    return {
                        label: week.label,
                        hours: totalHours,
                        formatted: formatSeconds(totalSeconds)
                    };
                } catch (error) {
                    console.error('Failed to fetch week data:', error);
                    return { label: week.label, hours: 0, formatted: '0h' };
                }
            })
        );

        renderWeeklyChart(weeklyData);
    } catch (error) {
        console.error('Failed to load weekly chart:', error);
        document.getElementById('weeklyChart').innerHTML = '<div style="color: var(--gray-500); font-size: 0.8rem;">Grafik yüklenemedi</div>';
    }
}

let weeklyChartInstance = null;

function renderWeeklyChart(weeklyData) {
    const canvas = document.getElementById('weeklyChart');

    if (!weeklyData || weeklyData.length === 0) {
        canvas.style.display = 'none';
        return;
    }

    canvas.style.display = 'block';

    // Destroy existing chart if any
    if (weeklyChartInstance) {
        weeklyChartInstance.destroy();
    }

    const expectedWeeklyHours = 40;

    // Calculate week numbers (son 5 hafta)
    const weekNumbers = [];
    const today = new Date();
    for (let i = 4; i >= 0; i--) {
        const weekDate = new Date(today);
        weekDate.setDate(weekDate.getDate() - (i * 7));
        const weekNumber = getWeekNumber(weekDate);
        weekNumbers.push(`W${weekNumber}`);
    }

    // Prepare data
    const hours = weeklyData.map(w => w.hours);
    const colors = weeklyData.map(w => w.hours < expectedWeeklyHours ? 'rgba(222, 53, 11, 1)' : 'rgba(0, 82, 204, 1)');

    // Create gradient
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 100);
    gradient.addColorStop(0, 'rgba(76, 154, 255, 0.4)');
    gradient.addColorStop(1, 'rgba(76, 154, 255, 0.05)');

    // Create chart
    weeklyChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: weekNumbers,
            datasets: [{
                label: 'Saat',
                data: hours,
                borderColor: 'rgb(0, 82, 204)',
                backgroundColor: gradient,
                borderWidth: 3,
                fill: true,
                tension: 0.5, // Very smooth curves
                pointBackgroundColor: colors,
                pointBorderColor: colors,
                pointRadius: 5,
                pointHoverRadius: 7,
                pointBorderWidth: 0,
                pointHoverBorderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    padding: 12,
                    titleFont: {
                        size: 13,
                        weight: '600'
                    },
                    bodyFont: {
                        size: 14,
                        weight: '700'
                    },
                    displayColors: false,
                    callbacks: {
                        title: function (tooltipItems) {
                            const index = tooltipItems[0].dataIndex;
                            return weeklyData[index].label;
                        },
                        label: function (context) {
                            return context.parsed.y.toFixed(1) + ' saat';
                        }
                    }
                }
            },
            scales: {
                y: {
                    display: false, // Hide Y axis completely
                    beginAtZero: true
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        font: {
                            size: 11,
                            weight: '500'
                        },
                        color: '#7A869A'
                    }
                }
            }
        }
    });
}

// Helper function to get week number
function getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

// Period Mode Functions
function handlePeriodModeToggle(e) {
    const isPeriodMode = e.target.checked;
    const endDateGroup = document.getElementById('endDateGroup');
    const endDateInput = document.getElementById('endDate');

    if (isPeriodMode) {
        endDateGroup.style.display = 'block';
        endDateInput.required = true;

        // Set end date to same as start date by default
        const startDate = document.getElementById('workDate').value;
        if (startDate) {
            endDateInput.value = startDate;
        }
    } else {
        endDateGroup.style.display = 'none';
        endDateInput.required = false;
        endDateInput.value = '';
    }
}

function getDateRange(startDateStr, endDateStr) {
    const dates = [];
    const startDate = new Date(startDateStr);
    const endDate = new Date(endDateStr);

    // Validate
    if (startDate > endDate) {
        return null;
    }

    // Generate all dates between start and end (inclusive)
    let currentDate = new Date(startDate);
    while (currentDate <= endDate) {
        dates.push(formatDate(new Date(currentDate)));
        currentDate.setDate(currentDate.getDate() + 1);
    }

    return dates;
}

async function createBulkWorklogs(dates, issueKey, timeSpent, comment) {
    try {
        const response = await fetch('/api/worklogs/bulk', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                dates,
                issueKey,
                timeSpent,
                comment
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Bulk worklog oluşturulamadı');
        }

        return result;
    } catch (error) {
        console.error('Bulk worklog error:', error);
        throw error;
    }
}

async function handleWorklogSubmit(event) {
    event.preventDefault();
    document.getElementById('submitBtn').disabled = true;

    try {
        // Get issue key from selected issue or hidden edit field
        const issueKey = selectedIssue?.key || document.getElementById('editIssueKey').value;
        const timeSpent = document.getElementById('timeSpent').value.trim();
        const workDate = document.getElementById('workDate').value;
        const comment = document.getElementById('comment').value;
        const isPeriodMode = document.getElementById('periodMode').checked;
        const endDate = document.getElementById('endDate').value;

        if (!issueKey) {
            showToast('Lütfen bir issue seçin', 'error');
            return;
        }

        if (!timeSpent || !workDate) {
            showToast('Lütfen tüm gerekli alanları doldurun', 'error');
            return;
        }

        // We already have the issue key, no need to fetch details again if we have selectedIssue
        // If we only have issueKey string (from edit), we might want to ensure we have details, 
        // but for worklog creation/update, key is enough.

        // If selectedIssue is null but we have issueKey (edit mode), create a minimal object
        const currentIssue = selectedIssue || { key: issueKey };
        const worklogId = document.getElementById('editWorklogId').value;

        let response;

        if (isPeriodMode) {
            if (!endDate) {
                showToast('Lütfen bitiş tarihini seçin', 'error');
                return;
            }
            const dates = getDateRange(workDate, endDate);
            if (!dates || dates.length === 0) {
                showToast('Geçersiz tarih aralığı', 'error');
                return;
            }

            const bulkResult = await createBulkWorklogs(dates, currentIssue.key, timeSpent, comment);
            showToast(`${bulkResult.succeeded.length} worklog başarıyla eklendi`, 'success');

            if (bulkResult.failed && bulkResult.failed.length > 0) {
                showToast(`${bulkResult.failed.length} worklog eklenemedi`, 'warning');
            }

            closeWorklogModal();
            await loadWorklogs();
        } else {
            if (worklogId) {
                // Update existing worklog
                response = await fetch(`/api/worklogs/${currentIssue.key}/${worklogId}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        timeSpent,
                        started: workDate,
                        comment
                    })
                });
            } else {
                // Create new worklog
                response = await fetch('/api/worklogs', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        issueKey: currentIssue.key,
                        timeSpent,
                        started: workDate,
                        comment
                    })
                });
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Worklog işlemi başarısız');
            }

            showToast(worklogId ? 'Worklog güncellendi' : 'Worklog eklendi', 'success');
            closeWorklogModal();
            await loadWorklogs();
        }
    } catch (error) {
        console.error('Worklog submit error:', error);
        showToast('Hata: ' + error.message, 'error');
    } finally {
        document.getElementById('submitBtn').disabled = false;
    }
}