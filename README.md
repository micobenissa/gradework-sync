# GradeWork Sync

I kept missing deadlines because my assignments were split between Gradescope and WebWork, so I made a browser extension that pulls them into Google Calendar and reminds me before they're due.

## What it does

- Reads your assignments and due dates when you open Gradescope or WebWork (UCalgary)
- Adds them to Google Calendar and keeps them in sync without making duplicates
- Sends browser reminders 7 days, 3 days, 24 hours, 6 hours and 1 hour before a deadline (you can turn each one on or off)

Built with React, Vite, Tailwind, the Google Calendar API and a small Supabase Edge Function for OAuth.

## Setup

You need your own Google OAuth client and a Supabase project. The Google client secret has to stay on a server, so a tiny Supabase function handles the token exchange.

1. **Google Cloud**: create a project, enable the **Google Calendar API**, and create an OAuth client of type **Web application**. Add the extension's redirect URL (whatever `chrome.identity.getRedirectURL()` returns in your browser) as an authorized redirect URI.
2. **Supabase**: deploy the bridge in `supabase/functions/google-oauth-bridge`:

   ```sh
   supabase secrets set GOOGLE_CLIENT_ID=your-client-id GOOGLE_CLIENT_SECRET=your-client-secret
   supabase functions deploy google-oauth-bridge --no-verify-jwt
   ```

3. **Fill in the placeholders**:
   - `utils/calendar.js`: `OAUTH_BRIDGE_URL` and `FALLBACK_CLIENT_ID`
   - `manifest.json`: replace `YOUR-PROJECT-REF` in `host_permissions`

## Run it

```sh
npm install
npm run build
```

The manifest in this repo is set up for Firefox. Open `about:debugging`, choose **This Firefox**, click **Load Temporary Add-on** and pick `dist/manifest.json`.

## Note

Not affiliated with Gradescope, WebWork or the University of Calgary.
