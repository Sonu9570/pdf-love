# PDFilo

PDFilo is a browser-based PDF and spreadsheet utility built with React, TypeScript, and Vite. PDF processing runs locally in the browser.

## Authentication (Supabase)

PDFilo supports email/password sign-up and sign-in, email confirmation, password recovery and update, persistent sessions, and sign-out through Supabase Auth. Signing in is optional; PDF tools remain available to guests.

### 1. Install dependencies

```bash
npm install
```

The Supabase JavaScript client is listed in `package.json`. This branch removes the old lockfile so npm can regenerate it for the added dependency.

### 2. Create and configure a Supabase project

1. Create a project at https://supabase.com/dashboard.
2. In **Project Settings → API**, copy the Project URL and publishable key (or legacy anon key).
3. In **Authentication → URL Configuration**, set the Site URL to your deployed app URL and add your local URL (for example, `http://localhost:5173`) to Redirect URLs.
4. In **Authentication → Providers → Email**, enable email/password sign-in. Keep email confirmation enabled for production.

### 3. Add environment variables

Copy `.env.example` to `.env.local` and fill in your actual project values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Restart Vite after changing environment variables. On Vercel, add the same variables in **Project → Settings → Environment Variables**, then redeploy.

**Security:** Only the publishable/anon key belongs in a browser app. Never put a Supabase `service_role` key or other secret in a `VITE_*` variable. Protect any database tables with Row Level Security (RLS).

### 4. Included auth flows

- Sign up with email and password; confirmation email when enabled.
- Email/password sign in and persistent, auto-refreshed sessions.
- Forgot password email and secure password update after recovery redirect.
- Sign out.
- Guest access: existing PDF and spreadsheet tools do not require an account.

### 5. Run and build

```bash
npm install
npm run dev
npm run build
```

## Tech stack

- React + TypeScript + Vite
- Supabase Auth
- pdf-lib and pdfjs-dist
- ExcelJS
- lucide-react
