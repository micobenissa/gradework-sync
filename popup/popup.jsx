import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../src/components/ui/card';
import { Switch } from '../src/components/ui/switch';
import { Badge } from '../src/components/ui/badge';
import '../src/index.css';

// Icon Components
function CalendarIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
      <line x1="16" x2="16" y1="2" y2="6" />
      <line x1="8" x2="8" y1="2" y2="6" />
      <line x1="3" x2="21" y1="10" y2="10" />
    </svg>
  );
}

function CheckIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ClockIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function SettingsIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.1a2 2 0 0 1-1-1.72v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function RefreshIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function BellIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

function ExternalLinkIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" x2="21" y1="14" y2="3" />
    </svg>
  );
}

function MoonIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function SunIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function CoffeeIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8z" />
      <path d="M16 10h1.5a2.5 2.5 0 1 1 0 5H16" />
      <path d="M5 8h11" />
      <path d="M6 18h9" />
      <path d="M9 5c0-.7.4-1.3 1-1.7" />
      <path d="M12 5c0-.7.4-1.3 1-1.7" />
      <path d="M7 5c0-.7.4-1.3 1-1.7" />
      <path d="M7 19.5h11" />
    </svg>
  );
}

function Popup() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gradescopeEnabled, setGradescopeEnabled] = useState(true);
  const [webworkEnabled, setWebworkEnabled] = useState(true);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [calendarConnecting, setCalendarConnecting] = useState(false);
  const [calendarAutoSyncing, setCalendarAutoSyncing] = useState(false);
  const [calendarSyncProgress, setCalendarSyncProgress] = useState(null);
  const [theme, setTheme] = useState('light');
  const progressTimeoutRef = useRef(null);
  const PROGRESS_CLEAR_DELAY = 2500;

  useEffect(() => {
    loadAssignments();
    loadPlatformToggles();
    checkCalendarStatus();
    
    // Load theme
    chrome.storage.sync.get(['theme'], (result) => {
      if (result.theme) {
        setTheme(result.theme);
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        setTheme('dark');
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (progressTimeoutRef.current) {
        clearTimeout(progressTimeoutRef.current);
      }
    };
  }, []);

  const scheduleProgressClear = (delay = PROGRESS_CLEAR_DELAY) => {
    if (progressTimeoutRef.current) {
      clearTimeout(progressTimeoutRef.current);
    }
    progressTimeoutRef.current = setTimeout(() => {
      setCalendarSyncProgress(null);
      progressTimeoutRef.current = null;
    }, delay);
  };

  function toggleTheme() {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    chrome.storage.sync.set({ theme: newTheme });
  }

  function loadAssignments() {
    chrome.storage.local.get(['assignments'], (result) => {
      const allAssignments = result.assignments || [];
      const now = new Date();
      
      const filtered = allAssignments.filter(assignment => {
        if (assignment.completed) return false;
        if (assignment.submitted === true) return false;
        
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
      
      setAssignments(filtered);
      setLoading(false);
    });
  }

  function loadPlatformToggles() {
    chrome.storage.sync.get(['enabledPlatforms'], (result) => {
      const enabled = result.enabledPlatforms || { gradescope: true, webwork: true };
      setGradescopeEnabled(enabled.gradescope !== false);
      setWebworkEnabled(enabled.webwork !== false);
    });
  }

  async function checkCalendarStatus() {
    try {
      if (typeof window.isAuthenticated === 'function') {
        const isAuth = await window.isAuthenticated();
        setCalendarConnected(isAuth);
      }
    } catch (error) {
      console.error('[Calendar] Error checking status:', error);
    }
  }

  async function runCalendarAutoSync({ showSuccessAlert = true } = {}) {
    if (typeof window.autoSyncAllUnsyncedAssignments !== 'function') {
      if (showSuccessAlert) {
        alert('Calendar sync is unavailable in this build.');
      }
      return null;
    }

    setCalendarAutoSyncing(true);
    try {
      const results = await window.autoSyncAllUnsyncedAssignments({
        onProgress: (info = {}) => {
          setCalendarSyncProgress({
            total: info.total ?? 0,
            completed: info.completed ?? 0,
            status: info.status || 'start',
            skipped: info.skipped || false
          });
          if ((info.status || '') === 'done') {
            scheduleProgressClear();
          }
        }
      });

      loadAssignments();

      if (showSuccessAlert) {
        let message = 'Successfully synced Google Calendar!';
        if (results?.skipped) {
          message += `\n\nAuto-sync skipped: ${results.reason || 'Auto-sync disabled.'}`;
        } else if (results?.synced > 0) {
          message += `\n\nAdded or confirmed ${results.synced} assignment(s).`;
        } else {
          message += '\n\nAll assignments were already synced.';
        }
        message += '\n\nNote: Events may take a few seconds to appear in Google Calendar.';
        alert(message);
      }

      return results;
    } catch (error) {
      console.error('[Calendar] Error during auto-sync:', error);
      if (showSuccessAlert) {
        alert('Calendar sync failed: ' + (error?.message || 'Unknown error'));
      }
      throw error;
    } finally {
      setCalendarAutoSyncing(false);
    }
  }

  async function handleCalendarConnect({ showSuccessAlert = true } = {}) {
    if (typeof window.getAuthToken !== 'function') {
      alert('Google Calendar integration is unavailable in this build.');
      return false;
    }

    setCalendarConnecting(true);
    try {
      await window.getAuthToken();
      await checkCalendarStatus();

      await runCalendarAutoSync({ showSuccessAlert });

      return true;
    } catch (error) {
      console.error('[Calendar] Connection error:', error);

      if (error?.message?.includes('redirect_uri_mismatch')) {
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
      } else if (error?.message && (error.message.includes('access_denied') || error.message.includes('403'))) {
        alert(
          'Access Denied Error!\n\n' +
          'This usually means the OAuth consent screen needs configuration.\n\n' +
          'Steps to fix:\n' +
          '1. Go to: https://console.cloud.google.com/apis/credentials/consent\n' +
          '2. Set "User Type" to "External"\n' +
          '3. Fill in required fields (app name, support email, developer email)\n' +
          '4. Add scope: https://www.googleapis.com/auth/calendar.events\n' +
          '5. Add your Google account under "Test users"\n' +
          '6. Save and try again'
        );
      } else if (showSuccessAlert) {
        alert('Failed to connect: ' + (error?.message || 'Unknown error'));
      }

      if (progressTimeoutRef.current) {
        clearTimeout(progressTimeoutRef.current);
        progressTimeoutRef.current = null;
      }
      setCalendarSyncProgress(null);

      return false;
    } finally {
      if (progressTimeoutRef.current) {
        clearTimeout(progressTimeoutRef.current);
        progressTimeoutRef.current = null;
      }
      setCalendarConnecting(false);
      setCalendarAutoSyncing(false);
    }
  }

  async function handleManualCalendarSync() {
    try {
      if (typeof window.isAuthenticated === 'function') {
        const isAuth = await window.isAuthenticated();
        if (!isAuth) {
          const connect = confirm('Connect to Google Calendar to sync all assignments now?');
          if (connect) {
            await handleCalendarConnect();
          }
          return;
        }
      }

      await runCalendarAutoSync({ showSuccessAlert: true });
    } catch {
      // runCalendarAutoSync already surfaced the error
    }
  }

  function formatDate(dateString) {
    if (!dateString) return 'Unknown';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid date';
    
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function getStatusDisplay(assignment) {
    const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
    const releaseDate = assignment.releaseDate ? new Date(assignment.releaseDate) : null;
    const now = new Date();

    if (!dueDate && releaseDate) {
      const daysUntilOpen = Math.max(1, Math.ceil((releaseDate - now) / (1000 * 60 * 60 * 24)));
      return {
        text: `Opens in ${daysUntilOpen} day${daysUntilOpen !== 1 ? 's' : ''}`,
        date: formatDate(assignment.releaseDate),
        color: 'text-slate-600 dark:text-slate-400'
      };
    }

    if (dueDate) {
      const hoursUntil = Math.ceil((dueDate - now) / (1000 * 60 * 60));
      const daysUntil = Math.ceil((dueDate - now) / (1000 * 60 * 60 * 24));
      
      if (hoursUntil <= 24) {
        return {
          text: `Due in ${hoursUntil} hr${hoursUntil !== 1 ? 's' : ''}`,
          date: formatDate(assignment.dueDate),
          color: 'text-red-600 dark:text-red-400 font-medium'
        };
      } else {
        return {
          text: `Due in ${daysUntil} day${daysUntil !== 1 ? 's' : ''}`,
          date: formatDate(assignment.dueDate),
          color: daysUntil <= 3 ? 'text-orange-600 dark:text-orange-400' : 'text-muted-foreground'
        };
      }
    }

    return { text: 'No due date', date: '', color: 'text-muted-foreground' };
  }

  const filteredAssignments = assignments.filter(a => {
    if (a.platform === 'gradescope' && !gradescopeEnabled) return false;
    if (a.platform === 'webwork' && !webworkEnabled) return false;
    return true;
  }).sort((a, b) => {
    const aDueDate = a.dueDate ? new Date(a.dueDate) : null;
    const bDueDate = b.dueDate ? new Date(b.dueDate) : null;
    
    if (aDueDate && bDueDate) return aDueDate - bDueDate;
    if (aDueDate && !bDueDate) return -1;
    if (!aDueDate && bDueDate) return 1;
    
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
  const unsyncedCount = filteredAssignments.filter(a => !a.calendarSynced).length;

  return (
    <div className={theme}>
      <div className="w-[400px] h-[500px] flex flex-col text-foreground antialiased transition-colors duration-200 bg-gradient-to-br from-slate-50 via-white to-slate-100 dark:from-slate-900 dark:via-slate-800 dark:to-slate-900">
        {/* Header */}
         <header className="px-4 py-3 border-b border-black/10 dark:border-white/10 bg-card sticky top-0 z-10 transition-colors duration-200">
          {/* Top row: Logo + Name + Theme + Support */}
          <div className="flex items-center justify-between mb-3">
             <div className="flex items-center gap-2.5">
               <div className="bg-primary/10 p-1.5 rounded-lg">
                 <img src={chrome.runtime.getURL('icons/thisoneuse.png')} alt="GradeWork Sync" className="w-5 h-5" />
               </div>
               <h1 className="text-base font-semibold text-foreground">GradeWork Sync</h1>
             </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-md"
                onClick={toggleTheme}
                title={theme === 'light' ? "Switch to Dark Mode" : "Switch to Light Mode"}
              >
                {theme === 'light' ? <MoonIcon className="w-5 h-5" /> : <SunIcon className="w-5 h-5" />}
              </Button>

              <a
                href="https://buymeacoffee.com/micobenissa"
                target="_blank"
                rel="noreferrer"
                className="h-9 w-9 inline-flex items-center justify-center rounded-md text-foreground hover:text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors no-underline"
                title="Buy me a coffee"
              >
                <CoffeeIcon className="w-5 h-5" />
              </a>
            </div>
           </div>
           
           {/* Bottom row: Platform toggles */}
           <div className="flex items-center gap-2">
             <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors duration-200 ${gradescopeEnabled ? 'bg-slate-50/50 border-slate-300 dark:bg-slate-800/30 dark:border-slate-600' : 'opacity-50 border-transparent bg-muted/30'}`}>
               <Switch 
                 id="gs-toggle"
                 className="scale-75"
                 useGray={true}
                 checked={gradescopeEnabled}
                 onCheckedChange={(checked) => {
                   setGradescopeEnabled(checked);
                   chrome.storage.sync.get(['enabledPlatforms'], (result) => {
                     const enabled = result.enabledPlatforms || { gradescope: true, webwork: true };
                     enabled.gradescope = checked;
                     chrome.storage.sync.set({ enabledPlatforms: enabled });
                   });
                 }}
               />
               <label htmlFor="gs-toggle" className="cursor-pointer select-none flex items-center gap-1.5">
                 <img src="../icons/gradescope-logo.jpg" alt="GS" className="w-4 h-4 rounded-sm object-contain" />
                 <span className="text-xs font-medium">Gradescope</span>
               </label>
             </div>
             
             <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors duration-200 ${webworkEnabled ? 'bg-slate-50/50 border-slate-300 dark:bg-slate-800/30 dark:border-slate-600' : 'opacity-50 border-transparent bg-muted/30'}`}>
               <Switch 
                 id="ww-toggle"
                 className="scale-75"
                 useGray={true}
                 checked={webworkEnabled}
                 onCheckedChange={(checked) => {
                   setWebworkEnabled(checked);
                   chrome.storage.sync.get(['enabledPlatforms'], (result) => {
                     const enabled = result.enabledPlatforms || { gradescope: true, webwork: true };
                     enabled.webwork = checked;
                     chrome.storage.sync.set({ enabledPlatforms: enabled });
                   });
                 }}
               />
               <label htmlFor="ww-toggle" className="cursor-pointer select-none flex items-center gap-1.5">
                 <img src="../icons/webwork-logo.png" alt="WW" className="w-4 h-4 rounded-sm object-contain" />
                 <span className="text-xs font-medium">WebWork</span>
               </label>
             </div>
           </div>
         </header>

        {/* Assignments List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gradient-to-b from-white via-gray-50 to-gray-100 dark:from-gray-900 dark:via-gray-800 dark:to-gray-950">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground space-y-2">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
              <p className="text-xs">Checking assignments...</p>
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center space-y-3 p-8 text-muted-foreground">
              <div className="bg-muted/50 p-4 rounded-2xl">
                <img 
                  src={chrome.runtime.getURL('icons/icon16.png')} 
                  alt="GradeWork Sync" 
                  className="w-16 h-16 opacity-60"
                />
              </div>
              <p className="text-sm">No upcoming assignments found.</p>
              <p className="text-xs text-muted-foreground">Visit Gradescope or WebWork to sync.</p>
            </div>
          ) : (
          <>
          {filteredAssignments.map((assignment) => {
            const status = getStatusDisplay(assignment);
            const isGradescope = assignment.platform === 'gradescope';
            const platformColor = isGradescope 
              ? 'text-white font-semibold'
              : 'bg-slate-100 text-slate-800 font-semibold dark:bg-slate-800/50 dark:text-slate-300';
            const platformStyle = isGradescope ? { backgroundColor: '#04393e' } : undefined;
            const platformName = isGradescope ? 'Gradescope' : 'WebWork';
            
            return (
              <Card
                key={assignment.id}
                className="group overflow-hidden border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-sm transition-all bg-card"
              >
                <div className="p-3">
                  {/* Card Header: Course & Platform */}
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-muted-foreground truncate max-w-[180px]">
                      {assignment.course}
                    </span>
                    <Badge
                      variant="secondary"
                      className={`text-[10px] px-1.5 py-0 h-5 hover:bg-opacity-80 ${platformColor} border-0 flex items-center gap-1`}
                      style={platformStyle}
                    >
                      <img 
                        src={isGradescope ? "../icons/gradescope-logo.jpg" : "../icons/webwork-logo.png"} 
                        alt="" 
                        className="w-3 h-3 rounded-[1px]"
                      />
                      {platformName}
                    </Badge>
                  </div>

                  {/* Card Title */}
                  <div className="flex justify-between items-start gap-3 mb-3">
                    <h3 
                      className="text-[15px] font-bold leading-tight text-slate-900 dark:text-card-foreground line-clamp-2 cursor-pointer hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                      onClick={() => assignment.url && chrome.tabs.create({ url: assignment.url })}
                      title={assignment.title}
                    >
                      {assignment.title}
                      {assignment.url && <ExternalLinkIcon className="inline-block w-3.5 h-3.5 ml-1.5 text-slate-500 dark:text-muted-foreground opacity-50 align-text-top" />}
                    </h3>
                  </div>

                  {/* Card Footer: Due Date & Actions */}
                  <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/5">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      <ClockIcon className={`w-3.5 h-3.5 ${status.color}`} />
                      <span className={`${status.color}`}>{status.text}</span>
                      <span className="text-slate-300 dark:text-muted-foreground">•</span>
                      <span className="text-slate-600 dark:text-muted-foreground">{status.date}</span>
                    </div>

                    <div className="flex items-center gap-1 opacity-100 group-hover:opacity-100 transition-opacity">
                        {/* Calendar Button */}
                        {assignment.calendarSynced ? (
                          <div className="p-1.5" title="Synced to Google Calendar">
                            <CalendarIcon className="w-4 h-4 text-foreground" />
                          </div>
                        ) : (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full"
                            title="Click to add this assignment to Google Calendar"
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (typeof window.addAssignmentToCalendar !== 'function') return;

                              try {
                                const isAuth = typeof window.isAuthenticated === 'function'
                                  ? await window.isAuthenticated()
                                  : false;

                                if (!isAuth) {
                                  const connect = confirm('Connect to Google Calendar and auto-sync all upcoming assignments now?');
                                  if (connect) {
                                    const connected = await handleCalendarConnect();
                                    if (connected) {
                                      loadAssignments();
                                    }
                                  }
                                  return;
                                }

                                await window.addAssignmentToCalendar(assignment);
                                loadAssignments();
                              } catch (err) {
                                if (err?.isAlreadySynced) {
                                  alert('This assignment is already in your Google Calendar.');
                                  loadAssignments();
                                } else {
                                  alert('Sync failed: ' + (err?.message || 'Unknown error'));
                                }
                              }
                            }}
                          >
                            <CalendarIcon className="w-4 h-4" />
                          </Button>
                        )}

                        {/* Complete Button */}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted/80 dark:hover:bg-muted/50 rounded-full transition-colors"
                          title="Mark as completed"
                          onClick={(e) => {
                            e.stopPropagation();
                            chrome.storage.local.get(['assignments'], (result) => {
                              const list = result.assignments || [];
                              const idx = list.findIndex(a => a.id === assignment.id);
                              if (idx !== -1) {
                                list[idx].completed = true;
                                chrome.storage.local.set({ assignments: list }, loadAssignments);
                              }
                            });
                          }}
                        >
                          <CheckIcon className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })
          }
          </>
          )}
        </div>

        {/* Footer Actions */}
        <footer className="p-3 bg-card border-t border-black/10 dark:border-white/10 flex items-center gap-4 text-xs transition-colors duration-200">
          <div className="flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${calendarConnected ? 'bg-green-500' : 'bg-muted-foreground/30'}`} />
              <span className="text-muted-foreground font-medium leading-tight">
                {calendarConnected ? 'Calendar Connected' : 'Calendar Offline'}
              </span>
            </div>
            {calendarSyncProgress && (
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-1">
                <div
                  className="h-full bg-emerald-500 dark:bg-emerald-400 transition-all duration-300"
                  style={{
                    width: `${Math.max(
                      5,
                      Math.min(
                        100,
                        calendarSyncProgress.total > 0
                          ? (calendarSyncProgress.completed / calendarSyncProgress.total) * 100
                          : (calendarSyncProgress.status === 'done' ? 100 : 15)
                      )
                    )}%`
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {calendarConnected ? (
               <Button 
                 variant="outline" 
                 size="sm" 
                 disabled={calendarAutoSyncing}
                 className="h-7 text-xs px-2.5 border-black dark:border-white hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-60"
                 onClick={handleManualCalendarSync}
               >
                 {calendarAutoSyncing ? 'Syncing…' : 'Sync All'}
               </Button>
             ) : (
               <Button 
                 variant="outline" 
                 size="sm" 
                 disabled={calendarConnecting}
                 className="h-7 text-xs px-2.5 border-black dark:border-white hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-60"
                 onClick={() => handleCalendarConnect()}
               >
                 {calendarConnecting ? 'Connecting…' : 'Connect'}
               </Button>
             )}
             
             <Button 
               variant="ghost" 
               size="icon" 
               className="h-7 w-7 hover:bg-gray-200 dark:hover:bg-gray-700 hover:text-foreground transition-colors" 
               title="Settings"
               onClick={() => chrome.runtime.openOptionsPage()}
             >
               <SettingsIcon className="w-4 h-4 text-muted-foreground" />
             </Button>
             
             <Button 
               variant="ghost" 
               size="icon" 
               className="h-7 w-7 hover:bg-gray-200 dark:hover:bg-gray-700 hover:text-foreground transition-colors"
               title="Refresh" 
               onClick={() => {
                  setLoading(true);
                  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (tabs[0]) chrome.tabs.reload(tabs[0].id);
                  });
                  setTimeout(loadAssignments, 1000);
               }}
             >
               <RefreshIcon className="w-4 h-4 text-muted-foreground" />
             </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<Popup />);
}
