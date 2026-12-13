// Google Calendar API integration
// FIREFOX VERSION: Uses launchWebAuthFlow() with secure OAuth bridge
// Firefox doesn't support chrome.identity.getAuthToken(), so we use launchWebAuthFlow exclusively

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

// Detect Firefox (browser namespace exists and chrome.identity.getAuthToken doesn't)
const isFirefox = typeof browser !== 'undefined' && 
  (!chrome.identity || typeof chrome.identity.getAuthToken !== 'function');

// Your deployed OAuth bridge (supabase/functions/google-oauth-bridge). See README.
const OAUTH_BRIDGE_URL = 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/google-oauth-bridge';

// Your Google OAuth client ID (Web application type). See README.
const FALLBACK_CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

// Track which auth method is being used
let usingChromeIdentity = null; // null = not determined, true = getAuthToken, false = launchWebAuthFlow

/**
 * Get the cached auth method from storage (survives service worker restarts)
 */
async function getAuthMethod() {
  if (usingChromeIdentity !== null) return usingChromeIdentity;
  
  return new Promise((resolve) => {
    chrome.storage.local.get(['authMethod'], (result) => {
      if (result.authMethod !== undefined) {
        usingChromeIdentity = result.authMethod;
        console.log('[Calendar] Restored auth method from storage:', usingChromeIdentity ? 'getAuthToken' : 'launchWebAuthFlow');
        resolve(usingChromeIdentity);
      } else {
        resolve(null);
      }
    });
  });
}

/**
 * Set the auth method in storage (persists across service worker restarts)
 */
async function setAuthMethod(method) {
  usingChromeIdentity = method;
  return new Promise((resolve) => {
    chrome.storage.local.set({ authMethod: method }, resolve);
  });
}

/**
 * Refresh the access token using the refresh token via the secure bridge
 */
async function refreshAccessToken(refreshToken) {
  console.log('[Calendar] Attempting to refresh access token via bridge...');
  console.log('[Calendar] Bridge URL:', OAUTH_BRIDGE_URL);
  
  try {
    const response = await fetch(OAUTH_BRIDGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken
      })
    });

    console.log('[Calendar] Bridge response status:', response.status);
    
    const data = await response.json();
    console.log('[Calendar] Bridge response data:', data.error ? `Error: ${data.error}` : 'Success');
    
    if (!response.ok) {
      throw new Error(data.error_description || data.error || `Refresh failed with status ${response.status}`);
    }

    const expiresAt = Date.now() + (data.expires_in * 1000);
    await new Promise(r => chrome.storage.local.set({
      googleCalendarToken: data.access_token,
      googleCalendarTokenExpiresAt: expiresAt
    }, r));

    console.log('[Calendar] Token refreshed successfully, expires in', data.expires_in, 'seconds');
    return data.access_token;
  } catch (error) {
    console.error('[Calendar] Refresh failed:', error.message);
    // Check if it's a network error (can't reach Supabase)
    if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
      console.error('[Calendar] Network error - check if Supabase URL is in host_permissions');
    }
    throw error;
  }
}

/**
 * Try to get token using Chrome's built-in getAuthToken (works when published)
 * @param {boolean} interactive - If true, shows auth popup if needed
 * @returns {Promise<string>} The access token
 */
function tryGetAuthToken(interactive) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || 'getAuthToken failed'));
        return;
      }
      if (token) {
        resolve(token);
      } else {
        reject(new Error('No token received'));
      }
    });
  });
}

/**
 * Fallback: Get token using launchWebAuthFlow + Secure Bridge (works for all Chromium browsers)
 * @param {boolean} interactive - If true, shows auth popup
 * @returns {Promise<string>} The access token
 */
function tryLaunchWebAuthFlow(interactive) {
  return new Promise((resolve, reject) => {
    // Check for stored tokens first
    chrome.storage.local.get([
      'googleCalendarToken', 
      'googleCalendarTokenExpiresAt', 
      'googleCalendarRefreshToken'
    ], async (result) => {
      // 1. If we have a valid access token, use it
      if (result.googleCalendarToken && result.googleCalendarTokenExpiresAt) {
        if (result.googleCalendarTokenExpiresAt > Date.now() + 5 * 60 * 1000) {
          resolve(result.googleCalendarToken);
          return;
        }
      }

      // 2. If token is missing OR expired, but we have a REFRESH token, use the bridge
      if (result.googleCalendarRefreshToken) {
        try {
          console.log('[Calendar] Access token missing or expired, refreshing via bridge...');
          const newToken = await refreshAccessToken(result.googleCalendarRefreshToken);
          resolve(newToken);
          return;
        } catch (e) {
          console.warn('[Calendar] Refresh failed, falling back to full auth');
        }
      }
      
      if (!interactive) {
        reject(new Error('No valid token available'));
        return;
      }
      
      // Interactive mode - launch OAuth flow (Authorization Code flow)
      const redirectUrl = chrome.identity.getRedirectURL();
      const authUrl = 'https://accounts.google.com/o/oauth2/auth?' +
        `client_id=${encodeURIComponent(FALLBACK_CLIENT_ID)}&` +
        `redirect_uri=${encodeURIComponent(redirectUrl)}&` +
        `response_type=code&` + // Request a CODE, not a token
        `scope=${encodeURIComponent(CALENDAR_SCOPE)}&` +
        `access_type=offline&` + // Request a refresh token
        `prompt=consent`; // Ensure we get a refresh token even if already authorized
      
      chrome.identity.launchWebAuthFlow(
        { url: authUrl, interactive: true },
        async (responseUrl) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          
          if (!responseUrl) {
            reject(new Error('No response URL'));
            return;
          }
          
          // Extract authorization code
          const codeMatch = responseUrl.match(/[?&]code=([^&]+)/);
          if (codeMatch && codeMatch[1]) {
            const code = decodeURIComponent(codeMatch[1]);
            
            try {
              console.log('[Calendar] Exchanging code for tokens via bridge...');
              // Exchange code for tokens via our secure bridge
              const bridgeResponse = await fetch(OAUTH_BRIDGE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  grant_type: 'authorization_code',
                  code: code,
                  redirect_uri: redirectUrl
                })
              });

              const tokenData = await bridgeResponse.json();
              if (!bridgeResponse.ok) throw new Error(tokenData.error || 'Token exchange failed');

              const expiresAt = Date.now() + (tokenData.expires_in * 1000);
              
              // Store all tokens
              await new Promise(r => chrome.storage.local.set({ 
                googleCalendarToken: tokenData.access_token,
                googleCalendarRefreshToken: tokenData.refresh_token || result.googleCalendarRefreshToken,
                googleCalendarTokenExpiresAt: expiresAt
              }, r));

              console.log('[Calendar] Bridge authentication successful');
              resolve(tokenData.access_token);
            } catch (bridgeError) {
              console.error('[Calendar] Bridge error:', bridgeError);
              reject(new Error('Bridge authentication failed: ' + bridgeError.message));
            }
          } else {
            reject(new Error('Failed to extract authorization code'));
          }
        }
      );
    });
  });
}

/**
 * Get OAuth token - Firefox uses launchWebAuthFlow exclusively
 * @param {boolean} interactive - If true, shows auth popup if needed
 */
async function getAuthToken(interactive = true) {
  // Firefox: Always use launchWebAuthFlow (getAuthToken not supported)
  if (isFirefox) {
    console.log('[Calendar] Firefox detected - using launchWebAuthFlow');
    try {
      const token = await tryLaunchWebAuthFlow(interactive);
      return token;
    } catch (error) {
      throw new Error('Authentication failed: ' + error.message);
    }
  }
  
  // Chrome/Chromium: Check for persisted auth method (survives service worker restarts)
  const method = await getAuthMethod();
  
  if (method === true) {
    try {
      return await tryGetAuthToken(interactive);
    } catch (error) {
      console.log('[Calendar] Cached getAuthToken method failed, re-detecting:', error.message);
      await setAuthMethod(null); // Reset and re-detect
    }
  } else if (method === false) {
    try {
      return await tryLaunchWebAuthFlow(interactive);
    } catch (error) {
      console.log('[Calendar] Cached launchWebAuthFlow method failed, re-detecting:', error.message);
      await setAuthMethod(null); // Reset and re-detect
    }
  }
  
  // First time or re-detecting - try getAuthToken (works when published)
  try {
    const token = await tryGetAuthToken(interactive);
    await setAuthMethod(true);
    console.log('[Calendar] Using chrome.identity.getAuthToken (published mode)');
    return token;
  } catch (error) {
    console.log('[Calendar] getAuthToken failed, trying launchWebAuthFlow (dev mode):', error.message);
    
    // Fall back to launchWebAuthFlow (works locally)
    try {
      const token = await tryLaunchWebAuthFlow(interactive);
      await setAuthMethod(false);
      console.log('[Calendar] Using launchWebAuthFlow (development mode)');
      return token;
    } catch (fallbackError) {
      throw new Error('Authentication failed: ' + fallbackError.message);
    }
  }
}

/**
 * Revoke token and clear cached auth (for disconnect)
 */
async function revokeAuthToken() {
  // Firefox: Only use local storage tokens (getAuthToken not supported)
  if (isFirefox) {
    return new Promise((resolve) => {
      chrome.storage.local.get(['googleCalendarToken', 'googleCalendarRefreshToken'], (result) => {
        const tokenToRevoke = result.googleCalendarRefreshToken || result.googleCalendarToken;
        if (tokenToRevoke) {
          fetch(`https://accounts.google.com/o/oauth2/revoke?token=${encodeURIComponent(tokenToRevoke)}`)
            .finally(() => {
              chrome.storage.local.remove([
                'googleCalendarToken', 
                'googleCalendarRefreshToken', 
                'googleCalendarTokenExpiresAt',
                'authMethod'
              ]);
              console.log('[Calendar] Token revoked (Firefox)');
              resolve();
            });
        } else {
          chrome.storage.local.remove(['authMethod']);
          console.log('[Calendar] No token to revoke');
          resolve();
        }
      });
    });
  }
  
  // Chrome: Try Chrome identity first
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      if (token) {
        // Remove from Chrome's cache
        chrome.identity.removeCachedAuthToken({ token }, () => {
          // Also revoke with Google
          fetch(`https://accounts.google.com/o/oauth2/revoke?token=${encodeURIComponent(token)}`)
            .finally(() => {
              // Also clear local storage tokens
              chrome.storage.local.remove([
                'googleCalendarToken', 
                'googleCalendarRefreshToken', 
                'googleCalendarTokenExpiresAt'
              ]);
              console.log('[Calendar] Token revoked');
              resolve();
            });
        });
      } else {
        // Try local storage token
        chrome.storage.local.get(['googleCalendarToken', 'googleCalendarRefreshToken'], (result) => {
          const tokenToRevoke = result.googleCalendarRefreshToken || result.googleCalendarToken;
          if (tokenToRevoke) {
            fetch(`https://accounts.google.com/o/oauth2/revoke?token=${encodeURIComponent(tokenToRevoke)}`)
              .finally(() => {
                chrome.storage.local.remove([
                  'googleCalendarToken', 
                  'googleCalendarRefreshToken', 
                  'googleCalendarTokenExpiresAt'
                ]);
                console.log('[Calendar] Token revoked (from storage)');
                resolve();
              });
          } else {
            console.log('[Calendar] No token to revoke');
            resolve();
          }
        });
      }
    });
  });
}

/**
 * Check if user is authenticated
 * Uses non-interactive mode to silently check/refresh token
 */
async function isAuthenticated() {
  try {
    // Try to get token silently (no popup)
    const token = await getAuthToken(false);
    return !!token;
  } catch (error) {
    console.log('[Calendar] Not authenticated:', error.message);
    return false;
  }
}

/**
 * Make authenticated API request to Google Calendar
 */
async function calendarApiRequest(endpoint, method = 'GET', body = null) {
  const token = await getAuthToken();
  
  const options = {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  };
  
  if (body) {
    options.body = JSON.stringify(body);
  }
  
  const response = await fetch(`${CALENDAR_API_BASE}${endpoint}`, options);
  
  if (!response.ok) {
    // Try to parse error response, but handle empty responses gracefully
    let errorData = { error: { message: response.statusText } };
    const contentType = response.headers.get('content-type');
    
    if (contentType && contentType.includes('application/json')) {
      try {
        const text = await response.text();
        if (text) {
          errorData = JSON.parse(text);
        }
      } catch (e) {
        // If JSON parsing fails, use status text
        errorData = { error: { message: response.statusText } };
      }
    }
    
    const errorMessage = errorData.error?.message || `API error: ${response.statusText}`;
    const statusCode = response.status;
    
    // Create error object with more details
    const errorObj = new Error(errorMessage);
    errorObj.statusCode = statusCode;
    errorObj.isDuplicate = statusCode === 409 || errorMessage.toLowerCase().includes('duplicate') || errorMessage.toLowerCase().includes('already exists');
    errorObj.isAuthError = statusCode === 401 || statusCode === 403;
    errorObj.isNotFound = statusCode === 404;
    errorObj.isDeleted = statusCode === 404 || errorMessage.toLowerCase().includes('deleted') || errorMessage.toLowerCase().includes('not found');
    
    throw errorObj;
  }
  
  // DELETE requests return 204 No Content (empty body)
  // GET/POST requests return JSON
  if (method === 'DELETE' || response.status === 204) {
    return null; // No content to parse
  }
  
  // Try to parse JSON, but handle empty responses
  const text = await response.text();
  if (!text || text.trim() === '') {
    return null;
  }
  
  try {
    return JSON.parse(text);
  } catch (e) {
    // If JSON parsing fails, return null
    console.warn('[Calendar] Failed to parse JSON response:', e);
    return null;
  }
}

/**
 * Format a Date object to RFC3339 string in a specific timezone
 * This ensures the date/time is correctly represented in Google Calendar
 * The Date object is already in the correct timezone context, we just need to format it
 */
function formatDateForCalendar(date, timeZone) {
  // The Date object represents a specific moment in time
  // We need to format it in the specified timezone to get the local time components
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  
  const parts = formatter.formatToParts(date);
  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value;
  const day = parts.find(p => p.type === 'day').value;
  const hour = parts.find(p => p.type === 'hour').value;
  const minute = parts.find(p => p.type === 'minute').value;
  const second = parts.find(p => p.type === 'second').value;
  
  // Format as RFC3339: YYYY-MM-DDTHH:mm:ss (without timezone, since we specify it separately)
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

/**
 * Create a calendar event from an assignment
 */
function createEventFromAssignment(assignment) {
  const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
  const releaseDate = assignment.releaseDate ? new Date(assignment.releaseDate) : null;
  
  // Use due date if available, otherwise use release date
  const eventDate = dueDate || releaseDate;
  
  if (!eventDate) {
    throw new Error('Assignment has no due date or release date');
  }
  
  // Use the user's local timezone for the calendar event
  // This ensures the time displayed matches what was extracted
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  
  // The Date object represents a moment in time (stored as UTC internally)
  // We need to format it in the local timezone to get the correct local time components
  // formatDateForCalendar will convert the UTC time to the specified timezone
  
  // Start time is 1 hour BEFORE the due date (so event starts 1 hour before due)
  const startDate = new Date(eventDate);
  startDate.setHours(startDate.getHours() - 1);
  const startDateTime = formatDateForCalendar(startDate, timeZone);
  
  // End time is at the due date (in the same timezone context)
  const endDateTime = formatDateForCalendar(eventDate, timeZone);
  
  const title = `${assignment.course} - ${assignment.title}`;
  const description = `Assignment from ${assignment.platform === 'gradescope' ? 'Gradescope' : 'WebWork'}`;
  const url = assignment.url || '';
  
  const event = {
    summary: title,
    description: `${description}\n\nLink: ${url}`,
    start: {
      dateTime: startDateTime,
      timeZone: timeZone
    },
    end: {
      dateTime: endDateTime,
      timeZone: timeZone
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 24 * 60 },  // 24 hours before
        { method: 'popup', minutes: 60 },       // 1 hour before
      ]
    }
  };
  
  // Add location if it's a URL
  if (url) {
    event.source = { title: assignment.platform, url: url };
  }
  
  return event;
}

/**
 * Add assignment to Google Calendar
 */
async function addAssignmentToCalendar(assignment, calendarId = 'primary') {
  console.log(`[Calendar] Attempting to sync "${assignment.title}" - ID: ${assignment.id}, Synced: ${assignment.calendarSynced}, EventID: ${assignment.calendarEventId}`);
  
  try {
    const event = createEventFromAssignment(assignment);
    const result = await calendarApiRequest(
      `/calendars/${calendarId}/events`,
      'POST',
      event
    );
    
    // Store calendar event ID with assignment
    if (result.id) {
      assignment.calendarEventId = result.id;
      assignment.calendarSynced = true;
      assignment.calendarSyncedAt = new Date().toISOString();
      
      // Update assignment in storage - wrap in Promise to properly await
      // CRITICAL: Handle storage errors gracefully - don't fail the entire sync if storage update fails
      // The event was successfully created in Google Calendar, so we should continue even if local storage fails
      // CRITICAL: Update ALL assignments with the same stable key to prevent duplicates
      try {
        await new Promise((resolve, reject) => {
          chrome.storage.local.get(['assignments'], (getResult) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
              return;
            }
            
            const assignments = getResult.assignments || [];
            let updated = false;
            
            // Update ALL assignments with the same stable key (not just by ID)
            // This prevents duplicates if the same assignment exists with different IDs
            const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
            
            assignments.forEach((a, index) => {
              const aStableKey = typeof getStableKey === 'function' ? getStableKey(a) : a.id;
              if (aStableKey === stableKey) {
                // Update sync status for all matching assignments
                assignments[index].calendarEventId = assignment.calendarEventId;
                assignments[index].calendarSynced = assignment.calendarSynced;
                assignments[index].calendarSyncedAt = assignment.calendarSyncedAt;
                updated = true;
                console.log(`[Calendar] Updated sync status for assignment "${a.title}" (ID: ${a.id}, key: ${stableKey})`);
              }
            });
            
            if (updated) {
              chrome.storage.local.set({ assignments }, () => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve();
                }
              });
            } else {
              // Assignment not found in storage, but that's okay - resolve anyway
              console.warn(`[Calendar] Assignment "${assignment.title}" not found in storage to update sync status`);
              resolve();
            }
          });
        });
      } catch (storageError) {
        // Storage update failed, but event was successfully created in Google Calendar
        // Log warning but don't throw - the sync was successful, just couldn't save status locally
        console.warn(`[Calendar] Failed to update local storage for "${assignment.title}" but event was created in Google Calendar:`, storageError);
        // Continue - the event exists in calendar, sync status will be updated on next extraction
      }
    }
    
    return result;
  } catch (error) {
    console.error('[Calendar] Error adding assignment:', error);
    // Enhance error with more context
    if (error.isDuplicate) {
      error.message = 'This assignment already exists in your Google Calendar';
      error.isAlreadySynced = true;
    } else if (error.isAuthError) {
      error.message = 'Authentication failed. Please reconnect to Google Calendar.';
    } else if (error.isAlreadySynced) {
      // Already handled above
    } else {
      error.message = `Failed to sync: ${error.message}`;
    }
    throw error;
  }
}

/**
 * Sync all future assignments to calendar
 */
async function syncAllAssignmentsToCalendar(assignments, options = {}) {
  const forceResync = options.forceResync === true;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  // CRITICAL: Deduplicate assignments first to prevent syncing the same assignment multiple times
  // This handles cases where the same assignment exists multiple times in storage with different IDs
  let dedupedAssignments = assignments;
  if (typeof dedupeAssignments === 'function') {
    dedupedAssignments = dedupeAssignments(assignments);
    if (dedupedAssignments.length !== assignments.length) {
      console.log(`[Calendar] Deduplicated ${assignments.length} assignments to ${dedupedAssignments.length} unique assignments`);
    }
  }
  
  const now = new Date();
  const futureAssignments = dedupedAssignments.filter(a => {
    if (a.completed || a.submitted) return false;
    // Skip already synced unless forcing a resync
    if (!forceResync && (a.calendarSynced === true || a.calendarEventId)) return false;
    
    const dueDate = a.dueDate ? new Date(a.dueDate) : null;
    const releaseDate = a.releaseDate ? new Date(a.releaseDate) : null;
    const targetDate = dueDate || releaseDate;
    
    return targetDate && targetDate > now;
  });
  
  const totalAssignments = futureAssignments.length;
  console.log(`[Calendar] syncAllAssignmentsToCalendar: ${totalAssignments} assignments to sync`);
  
  if (onProgress) {
    onProgress({
      total: totalAssignments,
      completed: 0,
      status: totalAssignments === 0 ? 'done' : 'start'
    });
  }
  
  const results = {
    success: [],
    failed: []
  };
  
  // Track assignments being synced by stable key to prevent concurrent duplicates
  const syncingKeys = new Set();
  
  if (totalAssignments === 0) {
    return results;
  }
  
  let completedCount = 0;
  
  for (const assignment of futureAssignments) {
    // Use stable key to prevent syncing the same assignment concurrently
    const stableKey = typeof getStableKey === 'function' ? getStableKey(assignment) : assignment.id;
    
    if (syncingKeys.has(stableKey)) {
      console.log(`[Calendar] Skipping "${assignment.title}" - already being synced (key: ${stableKey})`);
      continue; // Already syncing this assignment
    }
    
    syncingKeys.add(stableKey);
    
    try {
      await addAssignmentToCalendar(assignment);
      results.success.push(assignment);
      completedCount++;
      onProgress?.({
        total: totalAssignments,
        completed: completedCount,
        status: 'success',
        assignment
      });
      console.log(`[Calendar] Successfully synced "${assignment.title}"`);
    } catch (error) {
      // If already synced, treat as success (sync status was updated)
      if (error.isAlreadySynced) {
        results.success.push(assignment);
        completedCount++;
        onProgress?.({
          total: totalAssignments,
          completed: completedCount,
          status: 'success',
          assignment
        });
        console.log(`[Calendar] Assignment "${assignment.title}" already synced - sync status updated`);
      } else {
        // Categorize errors
        const errorInfo = {
          assignment,
          error: error.message,
          isAlreadySynced: false,
          isAuthError: error.isAuthError || false,
          // Network error only if there's a statusCode >= 500 (server error)
          // Errors without statusCode are validation/application errors, not network errors
          isNetworkError: error.statusCode && error.statusCode >= 500,
          statusCode: error.statusCode || null
        };
        results.failed.push(errorInfo);
        completedCount++;
        onProgress?.({
          total: totalAssignments,
          completed: completedCount,
          status: 'error',
          assignment,
          error: error.message
        });
        console.error(`[Calendar] Failed to sync "${assignment.title}":`, error.message);
      }
    } finally {
      // Remove from syncing set after completion
      syncingKeys.delete(stableKey);
    }
  }
  
  onProgress?.({
    total: totalAssignments,
    completed: completedCount,
    status: 'done',
    results
  });
  
  return results;
}

/**
 * Auto-sync all unsynced assignments when calendar connects
 * This is called automatically after successful authentication
 * Respects the calendarAutoSync setting
 */
async function autoSyncAllUnsyncedAssignments(options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  return new Promise((resolve, reject) => {
    // Check if auto-sync is enabled
    chrome.storage.sync.get(['calendarAutoSync'], (syncResult) => {
      const autoSyncEnabled = syncResult.calendarAutoSync !== false; // Default to true
      
      if (!autoSyncEnabled) {
        console.log('[Calendar] Auto-sync disabled - skipping automatic sync');
        onProgress?.({ total: 0, completed: 0, status: 'done', skipped: true });
        resolve({ success: [], failed: [], skipped: true, reason: 'Auto-sync disabled' });
        return;
      }
      
      // Verify calendar is connected
      if (typeof isAuthenticated !== 'function') {
        console.warn('[Calendar] isAuthenticated function not available');
        onProgress?.({ total: 0, completed: 0, status: 'done', skipped: true });
        resolve({ success: [], failed: [], skipped: true, reason: 'Authentication check unavailable' });
        return;
      }
      
      isAuthenticated().then((isConnected) => {
        if (!isConnected) {
          console.log('[Calendar] Calendar not connected - skipping automatic sync');
          onProgress?.({ total: 0, completed: 0, status: 'done', skipped: true });
          resolve({ success: [], failed: [], skipped: true, reason: 'Calendar not connected' });
          return;
        }
        
        // Get all assignments from storage
        chrome.storage.local.get(['assignments', 'calendarForceResync'], async (result) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          
          const assignments = result.assignments || [];
          const forceResync = result.calendarForceResync === true;
          
          if (assignments.length === 0) {
            console.log('[Calendar] No assignments to sync');
            if (forceResync) {
              chrome.storage.local.set({ calendarForceResync: false });
            }
            onProgress?.({ total: 0, completed: 0, status: 'done' });
            resolve({ success: [], failed: [], skipped: false, synced: 0 });
            return;
          }
          
          console.log(`[Calendar] Auto-syncing all unsynced assignments (${assignments.length} total)`);
          
          try {
            const results = await syncAllAssignmentsToCalendar(assignments, { forceResync, onProgress });
            const successCount = results.success.length;
            const failCount = results.failed.length;
            
            if (successCount > 0) {
              console.log(`[Calendar] Auto-synced ${successCount} assignment(s) successfully after calendar connection`);
            }
            if (failCount > 0) {
              console.warn(`[Calendar] Failed to auto-sync ${failCount} assignment(s) after calendar connection`);
            }
            
            if (forceResync) {
              chrome.storage.local.set({ calendarForceResync: false });
            }
            
            resolve({ ...results, skipped: false, synced: successCount });
          } catch (error) {
            console.error('[Calendar] Error during auto-sync after calendar connection:', error);
            if (forceResync) {
              chrome.storage.local.set({ calendarForceResync: false });
            }
            reject(error);
          }
        });
      }).catch(error => {
        console.error('[Calendar] Error checking authentication for auto-sync:', error);
        reject(error);
      });
    });
  });
}

/**
 * Remove assignment from calendar (if synced)
 */
async function removeAssignmentFromCalendar(assignment, calendarId = 'primary') {
  if (!assignment.calendarEventId) {
    return; // Not synced
  }
  
  try {
    await calendarApiRequest(
      `/calendars/${calendarId}/events/${assignment.calendarEventId}`,
      'DELETE'
    );
    
    // Clear calendar info from assignment
    assignment.calendarEventId = null;
    assignment.calendarSynced = false;
    assignment.calendarSyncedAt = null;
    
    // Update in storage - wrap in Promise to properly await
    await new Promise((resolve, reject) => {
      chrome.storage.local.get(['assignments'], (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        
        const assignments = result.assignments || [];
        const index = assignments.findIndex(a => a.id === assignment.id);
        if (index !== -1) {
          assignments[index] = assignment;
          chrome.storage.local.set({ assignments }, () => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
            } else {
              resolve();
            }
          });
        } else {
          // Assignment not found in storage, but that's okay - resolve anyway
          resolve();
        }
      });
    });
  } catch (error) {
    // If the event is already deleted (404) or "Resource has been deleted", 
    // treat it as success - the goal is achieved (event is gone)
    if (error.isNotFound || error.isDeleted || 
        error.message.toLowerCase().includes('deleted') ||
        error.message.toLowerCase().includes('not found')) {
      console.log(`[Calendar] Event for "${assignment.title}" already deleted - clearing sync status`);
      
      // Clear calendar info from assignment anyway
      assignment.calendarEventId = null;
      assignment.calendarSynced = false;
      assignment.calendarSyncedAt = null;
      
      // Update in storage
      await new Promise((resolve, reject) => {
        chrome.storage.local.get(['assignments'], (result) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          
          const assignments = result.assignments || [];
          const index = assignments.findIndex(a => a.id === assignment.id);
          if (index !== -1) {
            assignments[index] = assignment;
            chrome.storage.local.set({ assignments }, () => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
              } else {
                resolve();
              }
            });
          } else {
            resolve();
          }
        });
      });
      
      return; // Success - event is already gone
    }
    
    // For other errors, log and rethrow
    console.error('[Calendar] Error removing assignment:', error);
    throw error;
  }
}

/**
 * Remove all calendar events for all assignments
 * Used when extension reloads/updates to prevent duplicates
 */
async function removeAllCalendarEvents(calendarId = 'primary') {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(['assignments'], async (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      
      const assignments = result.assignments || [];
      const syncedAssignments = assignments.filter(a => a.calendarEventId);
      
      if (syncedAssignments.length === 0) {
        console.log('[Calendar] No calendar events to remove');
        resolve({ removed: 0, errors: [] });
        return;
      }
      
      console.log(`[Calendar] Removing ${syncedAssignments.length} calendar event(s) on reload/update`);
      
      const results = {
        removed: 0,
        errors: []
      };
      
      // Remove each calendar event
      for (const assignment of syncedAssignments) {
        try {
          await removeAssignmentFromCalendar(assignment, calendarId);
          results.removed++;
        } catch (error) {
          console.error(`[Calendar] Error removing event for ${assignment.title}:`, error);
          results.errors.push({ assignment: assignment.title, error: error.message });
          // Still clear the sync status even if deletion fails
          assignment.calendarEventId = null;
          assignment.calendarSynced = false;
          assignment.calendarSyncedAt = null;
        }
      }
      
      // Update all assignments in storage
      chrome.storage.local.set({ assignments }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          console.log(`[Calendar] Removed ${results.removed} calendar event(s), ${results.errors.length} error(s)`);
          resolve(results);
        }
      });
    });
  });
}

// Make functions available globally for popup and background script
// Firefox uses globalThis in background pages, Chrome service workers use self
const globalContext = typeof globalThis !== 'undefined' ? globalThis : 
                      typeof self !== 'undefined' ? self : 
                      typeof window !== 'undefined' ? window : {};

globalContext.getAuthToken = getAuthToken;
globalContext.revokeAuthToken = revokeAuthToken;
globalContext.isAuthenticated = isAuthenticated;
globalContext.addAssignmentToCalendar = addAssignmentToCalendar;
globalContext.syncAllAssignmentsToCalendar = syncAllAssignmentsToCalendar;
globalContext.autoSyncAllUnsyncedAssignments = autoSyncAllUnsyncedAssignments;
globalContext.removeAssignmentFromCalendar = removeAssignmentFromCalendar;
globalContext.removeAllCalendarEvents = removeAllCalendarEvents;

