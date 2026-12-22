import { chromium, type FullConfig } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { loginViaApi } from './helpers/auth';

const AUTH_FILE = path.join(__dirname, '.auth', 'user.json');

/**
 * Signs in once and saves the browser state for the tests that need a real
 * account. Does nothing when `TEST_EMAIL` or `TEST_PASSWORD` is unset.
 *
 * @param config - the resolved run configuration, which names the app's URL
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const email = process.env['TEST_EMAIL'];
  const password = process.env['TEST_PASSWORD'];

  if (!email || !password) {
    // No credentials — skip pre-auth setup; credential-dependent tests self-skip.
    return;
  }

  const authDir = path.dirname(AUTH_FILE);
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true });
  }

  const browser = await chromium.launch();
  const page = await browser.newPage({ baseURL: config.projects[0].use.baseURL });

  await loginViaApi(page);
  await page.context().storageState({ path: AUTH_FILE });
  await browser.close();
}
