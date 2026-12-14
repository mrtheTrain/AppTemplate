#!/usr/bin/env node
/**
 * Firebase App Template Bootstrapper
 *
 * Supports both interactive mode (`pnpm setup`) and non-interactive flag mode
 * (invoked by `new-firebase-app.ps1` so you only answer questions once).
 *
 * Flags:
 *   --name <displayName>       App display name
 *   --slug <packageSlug>       npm/pnpm package slug
 *   --project-id <id>          Firebase project ID (6-30 lowercase alphanumeric + hyphens)
 *   --existing                 Link an existing Firebase project instead of creating one
 *   --create-firestore         Attempt to create default Firestore database via CLI
 *   --location <region>        Firestore location (default: nam5)
 *   --deploy                   Run `pnpm build` and `firebase deploy --only hosting` at the end
 *   --yes                      Skip confirmation prompts when flags are supplied
 *   --dry-run                  Print actions without mutating files or cloud resources
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ROOT = process.cwd();
const IS_WIN = process.platform === 'win32';

function parseArgs(argv) {
  const args = {
    name: '',
    slug: '',
    projectId: '',
    existing: false,
    createFirestore: false,
    location: 'nam5',
    deploy: false,
    yes: false,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--name' && argv[i + 1]) args.name = argv[++i];
    else if (token === '--slug' && argv[i + 1]) args.slug = argv[++i];
    else if (token === '--project-id' && argv[i + 1]) args.projectId = argv[++i];
    else if (token === '--location' && argv[i + 1]) args.location = argv[++i];
    else if (token === '--existing') args.existing = true;
    else if (token === '--create-firestore') args.createFirestore = true;
    else if (token === '--deploy') args.deploy = true;
    else if (token === '--yes') args.yes = true;
    else if (token === '--dry-run') args.dryRun = true;
  }

  return args;
}

const CLI = parseArgs(process.argv.slice(2));
const DRY_RUN = CLI.dryRun;

function toSlug(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

function toTitle(slug) {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function isValidFirebaseProjectId(id) {
  return /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id);
}

function runCommand(cmd, args, options = {}) {
  const { capture = true, allowFailure = false } = options;
  if (DRY_RUN) {
    console.log(`  [dry-run] ${cmd} ${args.join(' ')}`);
    return { status: 0, stdout: '', stderr: '' };
  }

  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    shell: IS_WIN,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
  });

  if (res.error) {
    if (allowFailure) return { status: 1, stdout: '', stderr: res.error.message };
    throw res.error;
  }

  if (res.status !== 0 && !allowFailure) {
    const details = (res.stderr || res.stdout || '').trim();
    throw new Error(
      `Command failed (${cmd} ${args.join(' ')}):\n${details || `exit code ${res.status}`}`,
    );
  }

  return {
    status: res.status ?? 0,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

function parseJsonOutput(raw, context) {
  const trimmed = raw.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error(`Could not parse JSON from ${context}:\n${trimmed}`);
  }
  return JSON.parse(trimmed.slice(start, end + 1));
}

function replaceInFile(relPath, replacements) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) return;
  let content = fs.readFileSync(fullPath, 'utf8');
  for (const [search, replacement] of replacements) {
    content = content.split(search).join(replacement);
  }
  if (DRY_RUN) {
    console.log(`  [dry-run] Would update ${relPath}`);
    return;
  }
  fs.writeFileSync(fullPath, content, 'utf8');
}

function extractSdkConfig(parsed) {
  const result = parsed.result ?? parsed;
  if (result.sdkConfig) return result.sdkConfig;
  if (result.fileContents) {
    const match = result.fileContents.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
  }
  return result;
}

function ensureFirebaseAuth() {
  if (DRY_RUN) {
    console.log('  [dry-run] Checking Firebase CLI authentication');
    return;
  }

  const cliCheck = runCommand('firebase', ['--version'], { allowFailure: true });
  if (cliCheck.status !== 0) {
    console.error(
      '\nFirebase CLI not found. Install it globally first:\n  npm install -g firebase-tools\n',
    );
    process.exit(1);
  }
  console.log(`\nDetected Firebase CLI v${cliCheck.stdout.trim()}`);

  const loginCheck = runCommand('firebase', ['login:list'], { allowFailure: true });
  const combined = `${loginCheck.stdout}\n${loginCheck.stderr}`.toLowerCase();
  if (loginCheck.status !== 0 || combined.includes('no authorized accounts')) {
    console.log('\nNo active Firebase login detected. Launching `firebase login`...');
    runCommand('firebase', ['login'], { capture: false });
  } else {
    console.log('Firebase CLI is authenticated.');
  }
}

async function main() {
  const rl = readline.createInterface({ input, output });

  try {
    console.log('\n==============================================');
    console.log('  Firebase App Template Setup');
    console.log('==============================================');
    if (DRY_RUN) {
      console.log('  Running in --dry-run mode (no changes will be written)\n');
    }

    ensureFirebaseAuth();

    // 1. Resolve metadata (from CLI flags or interactive prompts)
    const folderSlug = toSlug(path.basename(ROOT)) || 'my-firebase-app';
    const defaultName = toTitle(folderSlug);

    let appName = CLI.name.trim();
    if (!appName) {
      const answer = await rl.question(`\nApp display name [${defaultName}]: `);
      appName = answer.trim() || defaultName;
    }

    const defaultSlug = toSlug(appName) || folderSlug;
    let appSlug = CLI.slug ? toSlug(CLI.slug) : '';
    if (!appSlug) {
      if (CLI.yes) {
        appSlug = defaultSlug;
      } else {
        const answer = await rl.question(`Package slug [${defaultSlug}]: `);
        appSlug = toSlug(answer.trim() || defaultSlug);
      }
    }

    let createNew = !CLI.existing;
    if (!CLI.yes && !CLI.existing && !CLI.projectId) {
      const modeInput = await rl.question(
        'Create a new Firebase project or link an existing one? (new/existing) [new]: ',
      );
      createNew = (modeInput.trim().toLowerCase() || 'new') !== 'existing';
    }

    let projectId = CLI.projectId.trim().toLowerCase();
    while (!projectId || !isValidFirebaseProjectId(projectId)) {
      if (projectId && !isValidFirebaseProjectId(projectId)) {
        console.log(
          '  Invalid project ID. Must start with a letter, end with a letter/number, and be 6-30 chars.',
        );
      }
      const suggestion =
        appSlug.length >= 6 && appSlug.length <= 30
          ? appSlug
          : `${appSlug}-app`.slice(0, 30);
      const idInput = await rl.question(
        `Firebase Project ID (6-30 lowercase letters/numbers/hyphens) [${suggestion}]: `,
      );
      projectId = (idInput.trim() || suggestion).toLowerCase();
    }

    let shouldCreateFirestore = CLI.createFirestore;
    let firestoreLocation = CLI.location || 'nam5';
    if (!CLI.yes && !CLI.createFirestore) {
      const createFirestoreInput = await rl.question(
        'Attempt to create default Firestore database via CLI? (y/N) [N]: ',
      );
      shouldCreateFirestore =
        createFirestoreInput.trim().toLowerCase() === 'y';
      if (shouldCreateFirestore) {
        const locInput = await rl.question(
          'Firestore location (e.g., nam5, us-west1, us-central1) [nam5]: ',
        );
        firestoreLocation = locInput.trim() || 'nam5';
      }
    }

    let shouldDeploy = CLI.deploy;
    if (!CLI.yes && !CLI.deploy) {
      const deployInput = await rl.question(
        'Build and deploy starter page to Firebase Hosting now? (Y/n) [Y]: ',
      );
      shouldDeploy = (deployInput.trim().toLowerCase() || 'y') === 'y';
    }

    // 2. Create Firebase project (if requested)
    if (createNew) {
      console.log(`\nCreating Firebase project "${projectId}"...`);
      let created = false;
      while (!created) {
        const res = runCommand(
          'firebase',
          ['projects:create', projectId, '--display-name', appName],
          { capture: false, allowFailure: true },
        );
        if (res.status === 0) {
          created = true;
        } else {
          console.log(
            `\nCould not create project "${projectId}" (ID may already be taken globally).`,
          );
          const retry = await rl.question(
            'Enter a different Project ID (or press Enter to abort): ',
          );
          if (!retry.trim()) {
            console.log('Setup cancelled.');
            process.exit(1);
          }
          projectId = retry.trim().toLowerCase();
        }
      }
    }

    // 3. Register Firebase Web App & retrieve SDK config
    console.log(`\nRegistering Web App "${appName}" on project "${projectId}"...`);
    let sdkConfig = {
      apiKey: 'DRY_RUN_API_KEY',
      authDomain: `${projectId}.firebaseapp.com`,
      projectId,
      storageBucket: `${projectId}.firebasestorage.app`,
      messagingSenderId: '000000000000',
      appId: '1:000000000000:web:dryrun',
      measurementId: '',
    };

    if (!DRY_RUN) {
      const createAppRes = runCommand('firebase', [
        'apps:create',
        'WEB',
        appName,
        '--project',
        projectId,
        '--json',
      ]);
      const createAppJson = parseJsonOutput(createAppRes.stdout, 'apps:create');
      const webAppId = createAppJson.result?.appId;

      if (!webAppId) {
        throw new Error('Firebase CLI did not return an appId from apps:create.');
      }

      console.log(`Fetching Web SDK config for app ${webAppId}...`);
      const sdkRes = runCommand('firebase', [
        'apps:sdkconfig',
        'WEB',
        webAppId,
        '--project',
        projectId,
        '--json',
      ]);
      const sdkJson = parseJsonOutput(sdkRes.stdout, 'apps:sdkconfig');
      sdkConfig = extractSdkConfig(sdkJson);
    }

    // 4. Optional Firestore database creation
    let firestoreReady = false;
    if (shouldCreateFirestore) {
      console.log(
        `\nCreating default Firestore database in "${firestoreLocation}"...`,
      );
      const fsRes = runCommand(
        'firebase',
        [
          'firestore:databases:create',
          '(default)',
          '--project',
          projectId,
          '--location',
          firestoreLocation,
        ],
        { capture: false, allowFailure: true },
      );
      if (fsRes.status === 0) {
        firestoreReady = true;
      } else {
        console.log(
          `Note: Could not auto-create Firestore via CLI. Create it in 1 click here:\n  https://console.firebase.google.com/project/${projectId}/firestore`,
        );
      }
    }

    // 5. Write .env.local (with overwrite safeguard)
    const envPath = path.join(ROOT, '.env.local');
    let writeEnv = true;
    if (fs.existsSync(envPath) && !DRY_RUN && !CLI.yes) {
      const overwrite = await rl.question(
        '\n.env.local already exists. Overwrite it? (y/N) [N]: ',
      );
      writeEnv = overwrite.trim().toLowerCase() === 'y';
    }

    if (writeEnv) {
      const envLines = [
        `VITE_FIREBASE_API_KEY=${sdkConfig.apiKey ?? ''}`,
        `VITE_FIREBASE_AUTH_DOMAIN=${sdkConfig.authDomain ?? ''}`,
        `VITE_FIREBASE_PROJECT_ID=${sdkConfig.projectId ?? projectId}`,
        `VITE_FIREBASE_STORAGE_BUCKET=${sdkConfig.storageBucket ?? ''}`,
        `VITE_FIREBASE_MESSAGING_SENDER_ID=${sdkConfig.messagingSenderId ?? ''}`,
        `VITE_FIREBASE_APP_ID=${sdkConfig.appId ?? ''}`,
        `VITE_FIREBASE_MEASUREMENT_ID=${sdkConfig.measurementId ?? ''}`,
        '',
        'VITE_USE_EMULATORS=false',
        '',
      ].join('\n');

      if (DRY_RUN) {
        console.log('  [dry-run] Would write .env.local');
      } else {
        fs.writeFileSync(envPath, envLines, 'utf8');
        console.log('Wrote .env.local');
      }
    } else {
      console.log('Kept existing .env.local intact.');
    }

    // 6. Update template files (.firebaserc, package.json, index.html, src/App.tsx)
    const firebasercPath = path.join(ROOT, '.firebaserc');
    const firebasercContent =
      JSON.stringify({ projects: { default: projectId } }, null, 2) + '\n';
    if (DRY_RUN) {
      console.log('  [dry-run] Would write .firebaserc');
    } else {
      fs.writeFileSync(firebasercPath, firebasercContent, 'utf8');
      console.log('Updated .firebaserc');
    }

    replaceInFile('package.json', [['__APP_SLUG__', appSlug]]);
    replaceInFile('index.html', [['__APP_NAME__', appName]]);
    replaceInFile('src/App.tsx', [['__APP_NAME__', appName]]);

    // 7. Build and deploy starter page (if requested)
    if (shouldDeploy) {
      console.log('\nBuilding production bundle (`pnpm build`)...');
      runCommand('pnpm', ['build'], { capture: false });

      const deployTargets = firestoreReady
        ? 'hosting,firestore:rules,firestore:indexes'
        : 'hosting';
      console.log(
        `\nDeploying starter page to Firebase (${deployTargets})...`,
      );
      runCommand(
        'firebase',
        ['deploy', '--only', deployTargets, '--project', projectId],
        { capture: false },
      );
    }

    console.log('\n==============================================');
    console.log(`  Ready: "${appName}"`);
    console.log('==============================================');
    if (shouldDeploy) {
      console.log(`  Live URL:         https://${projectId}.web.app`);
    }
    console.log(
      `  Firebase Console: https://console.firebase.google.com/project/${projectId}/overview`,
    );
    console.log(
      `  Auth Providers:   https://console.firebase.google.com/project/${projectId}/authentication/providers`,
    );
    if (!firestoreReady) {
      console.log(
        `  Firestore Setup:  https://console.firebase.google.com/project/${projectId}/firestore`,
      );
    }
    console.log('');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(`\nSetup failed: ${err.message}\n`);
  process.exit(1);
});
