# PDFilo

PDFilo is a browser-based PDF and spreadsheet utility built with React, TypeScript, and Vite. PDF processing runs locally in the browser.

## Authentication (Supabase)

PDFilo supports email/password sign-up and sign-in, email confirmation, password recovery, persistent sessions, and sign-out through Supabase Auth. Signing in is optional; the PDF tools remain available without an account.

### 1. Install dependencies

\`\`\`bash
npm install
\`\`\`

This installs the Supabase JavaScript client listed in \`package.json\` and refreshes \`package-lock.json\`.

### 2. Create a Supabase project

1. Create a project at [Supabase](https://supabase.com/dashboard).
2. In **Project Settings → API**, copy the Project URL and the publishable/anon key.
3. In **Authentication → URL Configuration**, set the Site URL to your deployed app URL (and add your local development URL, such as \`http://localhost:5173\`, to Redirect URLs).
4. In **Authentication → Providers → Email**, enable email/password sign-in. Keep email confirmation enabled for production.

### 3. Configure environment variables

Copy \`.env.example\` to \`.env.local\` and fill in the values:

\`\`\`env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
\`\`\`

Restart the Vite development server after changing environment variables.

For Vercel, add the same two variables under **Project → Settings → Environment Variables**, then redeploy.

> Only the Supabase publishable/anon key belongs in a browser app. Never put a Supabase \`service_role\` key or other secret key in a \`VITE_*\` variable. Protect database data with Row Level Security (RLS).

### 4. Authentication behaviour

- **Sign up:** creates a Supabase Auth user. If email confirmation is enabled, the user must click the confirmation link before signing in.
- **Sign in:** authenticates with email and password.
- **Forgot password:** sends a recovery email. Configure the app URL in Supabase Redirect URLs.
- **Session:** Supabase JS persists and refreshes the session in the browser.
- **Sign out:** ends the Supabase session.
- **Guest use:** all existing PDF tools remain available without signing in.

### 5. Run locally

\`\`\`bash
npm run dev
\`\`\`

Build for production:

\`\`\`bash
npm run build
\`\`\`

## Tech stack

- React + TypeScript + Vite
- Supabase Auth
- pdf-lib and pdfjs-dist
- ExcelJS
- lucide-react
