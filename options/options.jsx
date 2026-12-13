import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../src/components/ui/button';
import { Switch } from '../src/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../src/components/ui/card';
import { Badge } from '../src/components/ui/badge';
import '../src/index.css';

// Icons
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

function CopyIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function TrashIcon({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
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

function Options() {
  const [settings, setSettings] = useState({
    enabledPlatforms: { gradescope: true, webwork: true },
    reminderTiers: { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true },
    notificationsEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: 0,
    quietHoursEnd: 6,
    calendarAutoSync: false,
    theme: 'light'
  });
  const [status, setStatus] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [copySuccess, setCopySuccess] = useState(false);

  useEffect(() => {
    // Load settings
    chrome.storage.sync.get(null, (result) => {
      const defaults = {
        enabledPlatforms: { gradescope: true, webwork: true },
        reminderTiers: { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true },
        notificationsEnabled: true,
        quietHoursEnabled: false,
        quietHoursStart: 0,
        quietHoursEnd: 6,
        calendarAutoSync: false,
        theme: 'light'
      };
      
      const merged = { ...defaults, ...result };
      // Handle nested object merge for enabledPlatforms
      merged.enabledPlatforms = { ...defaults.enabledPlatforms, ...(result.enabledPlatforms || {}) };
      // Handle nested object merge for reminderTiers (migrate from multiTierReminders if needed)
      if (result.multiTierReminders !== undefined && !result.reminderTiers) {
        // Migrate old setting: if multiTierReminders was false, disable all tiers
        merged.reminderTiers = result.multiTierReminders ? defaults.reminderTiers : { '7d': false, '3d': false, '24h': false, '6h': false, '1h': false };
      } else {
        merged.reminderTiers = { ...defaults.reminderTiers, ...(result.reminderTiers || {}) };
      }
      
      // Determine theme - if not set, use system preference
      if (!result.theme) {
        merged.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      
      setSettings(merged);
      
      // Apply theme immediately
      if (merged.theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    });

    // Get Redirect URI
    try {
      setRedirectUri(chrome.identity.getRedirectURL());
    } catch (e) {
      console.error('Identity API not available');
    }
  }, []);

  useEffect(() => {
    // Update theme class when state changes
    if (settings.theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [settings.theme]);

  const updateSetting = (key, value) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    chrome.storage.sync.set({ [key]: value }, () => {
      // Optional: show saved toast
    });
  };

  const updatePlatform = (platform, checked) => {
    const newPlatforms = { ...settings.enabledPlatforms, [platform]: checked };
    updateSetting('enabledPlatforms', newPlatforms);
  };

  const updateReminderTier = (tier, checked) => {
    const newTiers = { ...settings.reminderTiers, [tier]: checked };
    updateSetting('reminderTiers', newTiers);
  };

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (e) {
      console.error('Failed to copy');
    }
  };

  const clearData = () => {
    if (confirm('Are you sure you want to clear all stored assignments? This cannot be undone.')) {
      chrome.storage.local.set({ assignments: [] }, () => {
        chrome.alarms.clearAll();
        // Clear the badge icon
        chrome.action.setBadgeText({ text: '' });
        setStatus('Data cleared successfully');
        setTimeout(() => setStatus(''), 3000);
      });
    }
  };

  return (
    <div className={`min-h-screen bg-slate-50 dark:bg-background text-foreground p-6 md:p-12 transition-colors duration-200`}>
      <div className="max-w-2xl mx-auto space-y-8">
        
        {/* Welcome Section - Intro Banner */}
        <Card 
          className={`${settings.theme === 'dark' ? 'shadow-none !bg-transparent border-transparent' : 'border-slate-200 shadow-lg bg-gradient-to-br from-white via-gray-50 to-gray-100'}`}
          style={settings.theme === 'dark' ? {
            background: 'linear-gradient(to right, #434343, #000000)',
            backgroundImage: 'linear-gradient(to right, #434343, #000000)',
            WebkitBackgroundImage: '-webkit-linear-gradient(to right, #434343, #000000)',
            borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            borderRight: 'none'
          } : {}}
        >
          <CardContent className="p-8 md:p-10 !bg-transparent">
            <div className="flex items-center gap-6">
              <div className="flex-shrink-0">
                <img 
                  src={chrome.runtime.getURL('icons/thisoneuse.png')} 
                  alt="GradeWork Sync" 
                  className="w-20 h-20 md:w-24 md:h-24 rounded-xl"
                />
              </div>
              <div className="flex-1">
                <h2 className="text-3xl md:text-4xl font-bold text-slate-900 dark:text-white mb-2">Settings for GradeWork Sync</h2>
                <p className="text-base md:text-lg text-slate-600 dark:text-muted-foreground">
                  Automatically sync your assignments from Gradescope & WebWork to Google Calendar and never miss a deadline.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Settings</h1>
            <p className="text-slate-500 dark:text-muted-foreground mt-1">Manage your assignment reminder preferences.</p>
          </div>
          <div className="flex items-center gap-2 bg-white dark:bg-card p-1 rounded-lg border border-slate-200 dark:border-border">
            <Button
              variant="ghost"
              size="sm"
              className={`h-8 px-3 ${settings.theme === 'light' ? 'bg-gray-200 dark:bg-gray-700 text-foreground' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}
              onClick={() => updateSetting('theme', 'light')}
            >
              <SunIcon className="w-4 h-4 mr-2" />
              Light
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={`h-8 px-3 ${settings.theme === 'dark' ? 'bg-gray-200 dark:bg-gray-700 text-foreground' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}
              onClick={() => updateSetting('theme', 'dark')}
            >
              <MoonIcon className="w-4 h-4 mr-2" />
              Dark
            </Button>
          </div>
        </div>

        {/* Platforms */}
        <Card className="border-slate-200 dark:border-border shadow-sm">
          <CardHeader>
            <CardTitle>Platforms</CardTitle>
            <CardDescription>Control which sites to extract assignments from.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="font-medium text-slate-900 dark:text-white">Gradescope</div>
                <div className="text-sm text-slate-500 dark:text-muted-foreground">Extract assignments from Gradescope courses</div>
              </div>
              <Switch
                checked={settings.enabledPlatforms.gradescope}
                onCheckedChange={(checked) => updatePlatform('gradescope', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="font-medium text-slate-900 dark:text-white">WebWork</div>
                <div className="text-sm text-slate-500 dark:text-muted-foreground">Extract assignments from WebWork courses</div>
              </div>
              <Switch
                checked={settings.enabledPlatforms.webwork}
                onCheckedChange={(checked) => updatePlatform('webwork', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Reminders */}
        <Card className="border-slate-200 dark:border-border shadow-sm">
          <CardHeader>
            <CardTitle>Reminders</CardTitle>
            <CardDescription>Configure how and when you want to be notified.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="font-medium text-slate-900 dark:text-white">Browser Notifications</div>
                <div className="text-sm text-slate-500 dark:text-muted-foreground">Receive pop-up notifications in Chrome</div>
              </div>
              <Switch
                checked={settings.notificationsEnabled}
                onCheckedChange={(checked) => updateSetting('notificationsEnabled', checked)}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-900 dark:text-white">Smart Reminders</div>
                  <div className="text-sm text-slate-500 dark:text-muted-foreground">
                    Choose when to receive reminders before assignments are due
                  </div>
                </div>
                <Switch
                  checked={(() => {
                    const tiers = settings.reminderTiers || {};
                    return Object.values(tiers).some(enabled => enabled === true);
                  })()}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      // Enable all tiers
                      updateSetting('reminderTiers', { '7d': true, '3d': true, '24h': true, '6h': true, '1h': true });
                    } else {
                      // Disable all tiers
                      updateSetting('reminderTiers', { '7d': false, '3d': false, '24h': false, '6h': false, '1h': false });
                    }
                  }}
                />
              </div>
              {(() => {
                const tiers = settings.reminderTiers || {};
                const isEnabled = Object.values(tiers).some(enabled => enabled === true);
                if (!isEnabled) return null;
                return (
                  <div className="space-y-2 pl-2">
                    <div className="flex items-center justify-between">
                      <div className="text-sm text-slate-700 dark:text-slate-300">7 days before</div>
                      <Switch
                        checked={settings.reminderTiers?.['7d'] ?? true}
                        onCheckedChange={(checked) => updateReminderTier('7d', checked)}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-sm text-slate-700 dark:text-slate-300">3 days before</div>
                      <Switch
                        checked={settings.reminderTiers?.['3d'] ?? true}
                        onCheckedChange={(checked) => updateReminderTier('3d', checked)}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-sm text-slate-700 dark:text-slate-300">24 hours before</div>
                      <Switch
                        checked={settings.reminderTiers?.['24h'] ?? true}
                        onCheckedChange={(checked) => updateReminderTier('24h', checked)}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-sm text-slate-700 dark:text-slate-300">6 hours before</div>
                      <Switch
                        checked={settings.reminderTiers?.['6h'] ?? true}
                        onCheckedChange={(checked) => updateReminderTier('6h', checked)}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="text-sm text-slate-700 dark:text-slate-300">1 hour before</div>
                      <Switch
                        checked={settings.reminderTiers?.['1h'] ?? true}
                        onCheckedChange={(checked) => updateReminderTier('1h', checked)}
                      />
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-border">
               <div className="flex items-center justify-between mb-4">
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-900 dark:text-white">Quiet Hours</div>
                  <div className="text-sm text-slate-500 dark:text-muted-foreground">Delay non-critical notifications</div>
                </div>
                <Switch
                  checked={settings.quietHoursEnabled}
                  onCheckedChange={(checked) => updateSetting('quietHoursEnabled', checked)}
                />
              </div>
              
              {settings.quietHoursEnabled && (
                <div className="grid grid-cols-2 gap-4 pl-2">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-500 dark:text-muted-foreground uppercase">Start Time (24h)</label>
                    <input 
                      type="number" 
                      min="0" max="23"
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      value={settings.quietHoursStart}
                      onChange={(e) => updateSetting('quietHoursStart', parseInt(e.target.value))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-500 dark:text-muted-foreground uppercase">End Time (24h)</label>
                    <input 
                      type="number" 
                      min="0" max="23"
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      value={settings.quietHoursEnd}
                      onChange={(e) => updateSetting('quietHoursEnd', parseInt(e.target.value))}
                    />
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Google Calendar */}
        <Card className="border-slate-200 dark:border-border shadow-sm">
          <CardHeader>
            <CardTitle>Google Calendar</CardTitle>
            <CardDescription>Sync your assignments automatically.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
             <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="font-medium text-slate-900 dark:text-white">Auto-sync Assignments</div>
                <div className="text-sm text-slate-500 dark:text-muted-foreground">Automatically add new assignments to calendar</div>
              </div>
              <Switch
                checked={settings.calendarAutoSync}
                onCheckedChange={(checked) => updateSetting('calendarAutoSync', checked)}
              />
            </div>

          </CardContent>
        </Card>

        {/* Data Management */}
        <Card className="border-red-100 dark:border-red-900/20 shadow-sm">
          <CardHeader>
            <CardTitle className="text-red-600 dark:text-red-400">Danger Zone</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="font-medium text-slate-900 dark:text-white">Clear All Data</div>
                <div className="text-sm text-slate-500 dark:text-muted-foreground">Remove all stored assignments. This cannot be undone.</div>
              </div>
              <Button variant="destructive" size="sm" onClick={clearData}>
                <TrashIcon className="w-4 h-4 mr-2" />
                Clear Data
              </Button>
            </div>
            {status && <p className="mt-2 text-sm text-green-600 font-medium">{status}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<Options />);
}

