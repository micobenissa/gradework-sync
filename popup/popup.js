// Popup script for displaying assignments

document.addEventListener('DOMContentLoaded', () => {
  loadAssignments();
  loadPlatformToggles();
  setupEventListeners();
  checkCalendarStatus();
});

function loadAssignments() {
  chrome.storage.local.get(['assignments'], (result) => {
    const assignments = result.assignments || [];
    
    // Filter assignments: only show future due dates (not submitted/completed)
    // Do NOT show overdue assignments - only upcoming ones
    const now = new Date();
    
    const filteredAssignments = assignments.filter(assignment => {
      // Step 1: Skip completed assignments
      if (assignment.completed) return false;
      
      // Step 2: Skip submitted assignments
      if (assignment.submitted === true) return false;
      

      // Step 3: Check timing - use due date if available, otherwise release date
      const targetDue = assignment.effectiveDueDate || assignment.dueDate;
      const targetRelease = assignment.releaseDate || null;
      
      if (targetDue) {
        const dueDate = new Date(targetDue);
        if (dueDate <= now) return false;
        return true;
      }
      
      if (targetRelease) {
        const releaseDate = new Date(targetRelease);
        if (releaseDate <= now) return false;
        return true;
      }
      
      return false;
    });
    
    displayAssignments(filteredAssignments);
  });
}

function loadPlatformToggles() {
  chrome.storage.sync.get(['enabledPlatforms'], (result) => {
    const enabled = result.enabledPlatforms || { gradescope: true, webwork: true };
    document.getElementById('gradescope-toggle').checked = enabled.gradescope !== false;
    document.getElementById('webwork-toggle').checked = enabled.webwork !== false;
  });
}

function displayAssignments(assignments) {
  const list = document.getElementById('assignments-list');
  
  if (assignments.length === 0) {
    list.innerHTML = '<p class="empty">No assignments found.<br>Visit Gradescope or WebWork to extract assignments.</p>';
    return;
  }
  
  // Filter by enabled platforms
  chrome.storage.sync.get(['enabledPlatforms'], (result) => {
    const enabled = result.enabledPlatforms || { gradescope: true, webwork: true };
    const filtered = assignments.filter(a => enabled[a.platform] !== false);
    
    if (filtered.length === 0) {
      list.innerHTML = '<p class="empty">No assignments for enabled platforms.</p>';
      return;
    }
    
    // Sort by due date first (active assignments), then by release date (future assignments)
    // Future assignments (no due date) should appear after active ones
    filtered.sort((a, b) => {
      const aDueDate = a.dueDate ? new Date(a.dueDate) : null;
      const bDueDate = b.dueDate ? new Date(b.dueDate) : null;
      
      // If both have due dates, sort by due date
      if (aDueDate && bDueDate) {
        return aDueDate - bDueDate;
      }
      
      // If only one has a due date, it comes first (active assignments before future)
      if (aDueDate && !bDueDate) return -1;
      if (!aDueDate && bDueDate) return 1;
      
      // If neither has a due date (both are future), sort by release date
      if (!aDueDate && !bDueDate) {
        const aRelease = a.releaseDate ? new Date(a.releaseDate) : null;
        const bRelease = b.releaseDate ? new Date(b.releaseDate) : null;
        if (!aRelease && !bRelease) return 0;
        if (!aRelease) return 1;
        if (!bRelease) return -1;
        return aRelease - bRelease;
      }
      
      return 0;
    });
    
    // Group by platform
    const byPlatform = {
      gradescope: filtered.filter(a => a.platform === 'gradescope'),
      webwork: filtered.filter(a => a.platform === 'webwork')
    };
    
    let html = '';
    
    ['gradescope', 'webwork'].forEach(platform => {
      if (byPlatform[platform].length > 0) {
        const platformName = platform.charAt(0).toUpperCase() + platform.slice(1);
        html += `<div class="platform-section">
          <h2>${platformName}</h2>`;
        
        byPlatform[platform].forEach(assignment => {
          // Use actual dueDate for display and calculation (not late due date)
          const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
          const releaseDate = assignment.releaseDate ? new Date(assignment.releaseDate) : null;
          const now = new Date();
          
          let statusClass = '';
          let statusText = '';
          let priorityClass = '';
          
          if (!dueDate && releaseDate) {
            priorityClass = 'priority-low';
            statusClass = 'upcoming';
            const daysUntilOpen = Math.max(1, Math.ceil((releaseDate - now) / (1000 * 60 * 60 * 24)));
            statusText = `Opens in ${daysUntilOpen} day${daysUntilOpen !== 1 ? 's' : ''} - ${formatDate(assignment.releaseDate)}`;
          } else if (!dueDate) {
            statusText = 'No due date';
            priorityClass = 'priority-low';
          } else {
            const isOverdue = dueDate < now;
            const timeDiff = dueDate - now;
            const daysUntil = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
            const hoursUntil = Math.ceil(timeDiff / (1000 * 60 * 60));
            
            // Note: If hoursUntil is negative, isOverdue will always be true (logically equivalent)
            // So we don't need to check for impossible conditions. Negative hoursUntil simply means overdue.
              // Build status text with both dates if late due date exists
              let dateDisplay = formatDate(assignment.dueDate);
              if (assignment.lateDueDate && assignment.dueDate) {
                const regularDue = formatDate(assignment.dueDate);
                const lateDue = formatDate(assignment.lateDueDate);
                dateDisplay = `${regularDue} (Late: ${lateDue})`;
              }
              
              // Determine priority and status
              if (isOverdue) {
                statusClass = 'overdue';
                priorityClass = 'priority-critical';
                statusText = `Overdue - ${dateDisplay}`;
              } else if (hoursUntil <= 24 && hoursUntil >= 0) {
                statusClass = 'soon';
                priorityClass = 'priority-critical';
                statusText = `Due in ${hoursUntil} hour${hoursUntil !== 1 ? 's' : ''} - ${dateDisplay}`;
              } else if (daysUntil <= 3 && daysUntil >= 0) {
                statusClass = 'soon';
                priorityClass = 'priority-high';
                statusText = `Due in ${daysUntil} day${daysUntil !== 1 ? 's' : ''} - ${dateDisplay}`;
              } else if (daysUntil <= 7 && daysUntil >= 0) {
                priorityClass = 'priority-medium';
                statusText = `Due in ${daysUntil} days - ${dateDisplay}`;
              } else if (daysUntil > 7) {
                priorityClass = 'priority-low';
                statusText = `Due in ${daysUntil} days - ${dateDisplay}`;
              } else {
                // Fallback for invalid dates
                statusClass = 'upcoming';
                priorityClass = 'priority-low';
                statusText = `Due ${dateDisplay}`;
              }
            }
          }
          
          const calendarIcon = assignment.calendarSynced 
            ? '<span class="calendar-icon synced" title="Synced to Google Calendar">📅</span>'
            : '<button class="calendar-sync-btn" data-id="' + assignment.id + '" title="Add to Google Calendar">📅</button>';
          
          // Determine submission status display
          const submissionStatus = assignment.submissionStatus || (assignment.submitted ? 'Submitted' : 'No Submission');
          let submissionStatusClass = '';
          let submissionStatusDisplay = submissionStatus;
          
          // Check if assignment is late (submitted but past due date)
          if (assignment.submitted && dueDate && dueDate < now) {
            const hoursLate = Math.ceil((now - dueDate) / (1000 * 60 * 60));
            const daysLate = Math.ceil((now - dueDate) / (1000 * 60 * 60 * 24));
            
            if (daysLate <= 1) {
              // Less than 1 day late - yellow
              submissionStatusClass = 'submission-status-late-yellow';
              submissionStatusDisplay = 'Submitted (Late)';
            } else {
              // More than 1 day late - red
              submissionStatusClass = 'submission-status-late-red';
              submissionStatusDisplay = 'Submitted (Late)';
            }
          } else if (assignment.submitted) {
            // Submitted on time - green
            submissionStatusClass = 'submission-status-submitted';
          } else {
            // Not submitted - red
            submissionStatusClass = 'submission-status-not-submitted';
          }
          
          html += `
            <div class="assignment-item ${statusClass} ${priorityClass}" data-id="${assignment.id}" data-url="${assignment.url || ''}">
              <div class="assignment-header">
                <div class="assignment-title">${escapeHtml(assignment.title)}</div>
                <div class="assignment-actions">
                  ${calendarIcon}
                  <button class="mark-done-btn" data-id="${assignment.id}" title="Mark as done">
                    <span class="check-icon">✓</span>
                  </button>
                </div>
              </div>
              <div class="assignment-course">${escapeHtml(assignment.course)}</div>
              <div class="assignment-submission-status ${submissionStatusClass}">${escapeHtml(submissionStatusDisplay)}</div>
              <div class="assignment-due">${statusText}</div>
            </div>
          `;
        });
        
        html += '</div>';
      }
    });
    
    list.innerHTML = html;
    
    // Add click handlers to assignment items
    list.querySelectorAll('.assignment-item').forEach(item => {
      const url = item.getAttribute('data-url');
      if (url) {
        item.style.cursor = 'pointer';
        item.addEventListener('click', (e) => {
          // Don't navigate if clicking buttons
          if (e.target.closest('.mark-done-btn') || e.target.closest('.calendar-sync-btn')) {
            return;
          }
          chrome.tabs.create({ url: url });
        });
      }
    });
    
    // Add click handlers to mark done buttons
    list.querySelectorAll('.mark-done-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const assignmentId = btn.getAttribute('data-id');
        markAssignmentCompleted(assignmentId, true);
      });
    });
    
    // Add click handlers to calendar sync buttons
    list.querySelectorAll('.calendar-sync-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const assignmentId = btn.getAttribute('data-id');
        await syncAssignmentToCalendar(assignmentId);
      });
    });
  });
}

function formatDate(dateString) {
  if (!dateString) return 'Unknown';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 'Invalid date';
  
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function setupEventListeners() {
  // Options button
  document.getElementById('options-btn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
  
  // Refresh button
  document.getElementById('refresh-btn').addEventListener('click', () => {
    // Get current tab and reload to trigger content scripts
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.reload(tabs[0].id);
        // Reload assignments after a short delay
        setTimeout(() => {
          loadAssignments();
        }, 1000);
      }
    });
  });
  
  // Test notification button
  const testNotificationBtn = document.getElementById('test-notification-btn');
  if (testNotificationBtn) {
    testNotificationBtn.addEventListener('click', () => {
      console.log('[Assignment Reminder] Test notification button clicked');
      
      chrome.runtime.sendMessage({ type: 'TEST_NOTIFICATION' }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('[Assignment Reminder] Error sending test notification message:', chrome.runtime.lastError);
          alert('Error: ' + chrome.runtime.lastError.message);
        } else if (response) {
          if (response.success) {
            console.log('[Assignment Reminder] Test notification sent successfully');
            // Show brief feedback
            testNotificationBtn.textContent = 'Sent!';
            setTimeout(() => {
              testNotificationBtn.textContent = 'Test Notification';
            }, 2000);
          } else {
            console.error('[Assignment Reminder] Test notification failed:', response.error);
            alert('Notification failed: ' + (response.error || 'Unknown error'));
          }
        } else {
          console.warn('[Assignment Reminder] No response from background script');
        }
      });
    });
  } else {
    console.error('[Assignment Reminder] Test notification button not found in DOM');
  }
  
  // Platform toggles
  ['gradescope', 'webwork'].forEach(platform => {
    const toggle = document.getElementById(`${platform}-toggle`);
    toggle.addEventListener('change', (e) => {
      chrome.storage.sync.get(['enabledPlatforms'], (result) => {
        const enabled = result.enabledPlatforms || { gradescope: true, webwork: true };
        enabled[platform] = e.target.checked;
        chrome.storage.sync.set({ enabledPlatforms: enabled }, () => {
          loadAssignments(); // Refresh display
        });
      });
    });
  });
  
  // Listen for storage changes to update display
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.assignments) {
      loadAssignments();
    }
  });
  
  // Calendar buttons
  const connectBtn = document.getElementById('connect-calendar-btn');
  const syncAllBtn = document.getElementById('sync-all-calendar-btn');
  
  if (connectBtn) {
    connectBtn.addEventListener('click', async () => {
      await connectCalendar();
    });
  }
  
  if (syncAllBtn) {
    syncAllBtn.addEventListener('click', async () => {
      await syncAllAssignments();
    });
  }
}

// Calendar functions
async function checkCalendarStatus() {
  try {
    const isAuth = await isAuthenticated();
    updateCalendarUI(isAuth);
  } catch (error) {
    console.error('[Calendar] Error checking status:', error);
    updateCalendarUI(false);
  }
}

function updateCalendarUI(isConnected) {
  const statusText = document.getElementById('calendar-status-text');
  const connectBtn = document.getElementById('connect-calendar-btn');
  const syncAllBtn = document.getElementById('sync-all-calendar-btn');
  
  if (isConnected) {
    if (statusText) statusText.textContent = '✓ Connected';
    if (connectBtn) connectBtn.style.display = 'none';
    if (syncAllBtn) syncAllBtn.style.display = 'inline-block';
  } else {
    if (statusText) statusText.textContent = 'Not connected';
    if (connectBtn) connectBtn.style.display = 'inline-block';
    if (syncAllBtn) syncAllBtn.style.display = 'none';
  }
}

async function connectCalendar() {
  const connectBtn = document.getElementById('connect-calendar-btn');
  const originalText = connectBtn.textContent;
  
  try {
    connectBtn.textContent = 'Connecting...';
    connectBtn.disabled = true;
    
    // This will trigger OAuth flow
    await getAuthToken();
    
    await checkCalendarStatus();
    
    // Auto-sync all unsynced assignments after successful connection
    if (typeof autoSyncAllUnsyncedAssignments === 'function') {
      try {
        const syncResults = await autoSyncAllUnsyncedAssignments();
        if (syncResults.synced > 0) {
          alert(`Successfully connected to Google Calendar!\n\nAuto-synced ${syncResults.synced} assignment(s) to your calendar.`);
        } else if (!syncResults.skipped) {
          alert('Successfully connected to Google Calendar!\n\nAll assignments are already synced.');
        } else {
          alert('Successfully connected to Google Calendar!');
        }
      } catch (syncError) {
        console.error('[Calendar] Error during auto-sync after connection:', syncError);
        alert('Successfully connected to Google Calendar!\n\nNote: Some assignments may need to be synced manually.');
      }
    } else {
      alert('Successfully connected to Google Calendar!');
    }
  } catch (error) {
    console.error('[Calendar] Connection error:', error);
    
    // If redirect URI mismatch, show helpful message
    if (error.message && error.message.includes('redirect_uri_mismatch')) {
      const redirectUrl = chrome.identity.getRedirectURL();
      alert(
        'Redirect URI Mismatch Error!\n\n' +
        'Please add this redirect URI to Google Cloud Console:\n\n' +
        redirectUrl + '\n\n' +
        'Steps:\n' +
        '1. Go to: https://console.cloud.google.com/apis/credentials\n' +
        '2. Click your OAuth 2.0 Client ID\n' +
        '3. Under "Authorized redirect URIs", click "Add URI"\n' +
        '4. Paste the URI above exactly\n' +
        '5. Click "Save"\n' +
        '6. Try again'
      );
    } else if (error.message && (error.message.includes('access_denied') || error.message.includes('403'))) {
      alert(
        'Access Denied Error!\n\n' +
        'This usually means the OAuth consent screen needs configuration.\n\n' +
        'Steps to fix:\n' +
        '1. Go to: https://console.cloud.google.com/apis/credentials/consent\n' +
        '2. Make sure "User Type" is set to "External" (for personal use)\n' +
        '3. Fill in required fields:\n' +
        '   - App name: "Assignment Reminder Extension"\n' +
        '   - User support email: your email\n' +
        '   - Developer contact: your email\n' +
        '4. Click "Save and Continue"\n' +
        '5. On "Scopes" page, click "Add or Remove Scopes"\n' +
        '6. Add: https://www.googleapis.com/auth/calendar.events\n' +
        '7. Click "Update" then "Save and Continue"\n' +
        '8. On "Test users" page, add your Google account email\n' +
        '9. Click "Save and Continue" through the rest\n' +
        '10. Try connecting again'
      );
    } else {
      alert('Failed to connect: ' + error.message);
    }
  } finally {
    connectBtn.textContent = originalText;
    connectBtn.disabled = false;
  }
}

async function syncAssignmentToCalendar(assignmentId) {
  try {
    // Check auth first
    const isAuth = await isAuthenticated();
    if (!isAuth) {
      const connect = confirm('Please connect to Google Calendar first. Connect now?');
      if (connect) {
        await connectCalendar();
        return;
      }
      return;
    }
    
    // Get assignment - wrap in Promise to properly await
    const result = await new Promise((resolve, reject) => {
      chrome.storage.local.get(['assignments'], (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(result);
        }
      });
    });
    
    const assignments = result.assignments || [];
    const assignment = assignments.find(a => a.id === assignmentId);
    
    if (!assignment) {
      alert('Assignment not found');
      return;
    }
    
    if (assignment.calendarSynced) {
      alert('Assignment already synced to calendar');
      return;
    }
    
    try {
      await addAssignmentToCalendar(assignment);
      alert(`"${assignment.title}" added to Google Calendar!`);
      loadAssignments(); // Refresh to show synced icon
    } catch (error) {
      console.error('[Calendar] Sync error:', error);
      alert('Failed to sync: ' + error.message);
    }
  } catch (error) {
    console.error('[Calendar] Error:', error);
    alert('Error: ' + error.message);
  }
}

async function syncAllAssignments() {
  const syncAllBtn = document.getElementById('sync-all-calendar-btn');
  const originalText = syncAllBtn.textContent;
  
  try {
    syncAllBtn.textContent = 'Syncing...';
    syncAllBtn.disabled = true;
    
    // Check auth
    const isAuth = await isAuthenticated();
    if (!isAuth) {
      alert('Please connect to Google Calendar first');
      return;
    }
    
    // Get all assignments - wrap in Promise to properly await
    const result = await new Promise((resolve, reject) => {
      chrome.storage.local.get(['assignments'], (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(result);
        }
      });
    });
    
    const assignments = result.assignments || [];
    const results = await syncAllAssignmentsToCalendar(assignments);
    
    const successCount = results.success.length;
    const failCount = results.failed.length;
    
    if (successCount > 0 && failCount === 0) {
      alert(`Successfully synced ${successCount} assignment(s) to Google Calendar!`);
    } else if (successCount > 0) {
      alert(`Synced ${successCount} assignment(s). ${failCount} failed.`);
    } else {
      alert(`Failed to sync assignments. ${failCount} error(s).`);
    }
    
    loadAssignments(); // Refresh display
  } catch (error) {
    console.error('[Calendar] Sync all error:', error);
    alert('Error syncing: ' + error.message);
  } finally {
    syncAllBtn.textContent = originalText;
    syncAllBtn.disabled = false;
  }
}

function markAssignmentCompleted(assignmentId, completed) {
  chrome.runtime.sendMessage({
    type: 'MARK_COMPLETED',
    assignmentId: assignmentId,
    completed: completed
  }, (response) => {
    if (response && response.success) {
      // Reload assignments to reflect the change
      loadAssignments();
    } else {
      console.error('Error marking assignment as completed:', response?.error);
    }
  });
}

