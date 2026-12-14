# Firebase App Template (Vite + React + TypeScript + Tailwind v4)

Reusable GitHub Template repository + one-command Windows PowerShell launcher (`new-firebase-app.ps1`) that creates a new GitHub repo from this template, logs into Firebase, creates the Firebase project, registers the Web App, writes `.env.local` & `.firebaserc`, builds the app, deploys the starter page live to Firebase Hosting, and pushes the initialized commit.

## One-Time Setup

1. **Publish this repo as a GitHub Template**:
   ```powershell
   git init
   git add .
   git commit -m "Initial Firebase app template"
   git branch -M main
   git remote add origin https://github.com/<your-username>/firebase-app-template.git
   git push -u origin main
   ```
   Then open **Settings → General** on GitHub and check **Template repository**.

2. **Install prerequisites (once on Windows)**:
   - **Node.js 20+**
   - **pnpm**: `corepack enable; corepack prepare pnpm@latest --activate`
   - **Firebase CLI**: `npm install -g firebase-tools`
   - **GitHub CLI**: `winget install --id GitHub.cli`

3. **Save the launcher in your workspace root** (e.g. `C:\Source\new-firebase-app.ps1`).

## Spinning Up a New App (Every Time)

From `C:\Source\` in PowerShell, run:

```powershell
.\new-firebase-app.ps1 -OpenBrowser
```

It will:
1. Verify/trigger `gh auth login` and `firebase login`
2. Ask for your app name, repo slug, visibility, and Firebase Project ID
3. Create the new GitHub repo from your template and clone it
4. Run `pnpm install`
5. Create the Firebase project, register the Web App, and generate `.env.local` and `.firebaserc`
6. Build (`pnpm build`) and deploy the starter page to `https://<project-id>.web.app`
7. Commit and push the initialized project to GitHub

*Tip: Preview the flow without touching GitHub or Firebase using `.\new-firebase-app.ps1 -DryRun`.*

## Common Scripts (Inside Any Generated App)

| Command | What it does |
| --- | --- |
| `pnpm setup` | Run the Firebase bootstrapper standalone (supports `--deploy`, `--dry-run`, `--existing`) |
| `pnpm dev` | Starts the Vite dev server |
| `pnpm dev:emulators` | Starts local Firebase Auth, Firestore, and Hosting emulators (`VITE_USE_EMULATORS=true`) |
| `pnpm lint` | Runs ESLint across `src/` |
| `pnpm typecheck` | Runs strict TypeScript checks |
| `pnpm test` | Runs Vitest unit/component tests |
| `pnpm deploy` | Builds `dist/` and deploys Hosting + Firestore rules/indexes |
