const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');
const { stdin, stdout } = require('process');
const { chromium } = require('@playwright/test');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

async function main() {
  const targetUrl = process.argv[2];
  if (!targetUrl) {
    throw new Error('Usage: npm run auth:save -- https://your-site.example/');
  }

  const storageState = process.env.AUDIT_STORAGE_STATE?.trim() || 'test-data/audit-storage-state.json';
  const outputPath = path.resolve(__dirname, '..', storageState);
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  const prompt = readline.createInterface({ input: stdin, output: stdout });

  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    stdout.write(
      '\nComplete the site\'s normal sign-in or human verification in the browser. ' +
        'When the intended page is visible, return here and press Enter to save this session.\n'
    );
    await prompt.question('Press Enter to save the approved session... ');
    const stillChallenged = await page.evaluate(() => {
      const title = document.title;
      const body = document.body?.innerText ?? '';
      const challengeFrame = document.querySelector(
        'iframe[src*="challenges.cloudflare.com"], iframe[src*="/cdn-cgi/challenge-platform/"]'
      );
      return Boolean(challengeFrame) ||
        /just a moment|performing security verification|security challenge/i.test(title) ||
        /verify you are human|complete the security check|performing security verification|website uses a security service to protect against malicious bots/i.test(
          body
        );
    });
    if (stillChallenged) {
      throw new Error('The browser still shows a security challenge; no session state was saved.');
    }
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    await context.storageState({ path: outputPath });
    stdout.write(`Saved browser session state to ${outputPath}\n`);
  } finally {
    prompt.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
