import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { reserveOutput } from './output.mjs';

const acceptedHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
const ignoredExtensions = /\.(?:zip|tar|gz|exe|msi|pdf|png|jpe?g|gif|webp|svg|css|js|json|xml|mp[34]|woff2?)$/i;

export function localTarget(input) {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || !acceptedHosts.has(url.hostname) || url.username || url.password) {
    throw new Error('Use an explicitly authorized loopback HTTP(S) app, without credentials in the URL.');
  }
  if (url.search) throw new Error('Use a start URL without query parameters.');
  url.hash = '';
  return url;
}

export function crawlableLink(href, from, scope) {
  try {
    const url = new URL(href, from);
    if (url.origin !== scope || url.username || url.password || url.search || ignoredExtensions.test(url.pathname)) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

const diagnostic = (value) => String(value).replace(/[\r\n\t]+/g, ' ').slice(0, 280);
const briefPath = (url) => new URL(url).pathname;
const pageTimeout = 8000;

async function discoverLinks(page, scope, from) {
  const links = await page.locator('a[href]:visible:not([download])').evaluateAll(anchors =>
    anchors.slice(0, 100).map(anchor => anchor.getAttribute('href')).filter(Boolean)
  );
  return [...new Set(links.map(link => crawlableLink(link, from, scope)).filter(Boolean))];
}

export function crawlStatus(pages, truncated) {
  if (pages.some(page => page.issues.length)) return 'fail';
  return truncated || !pages.length ? 'incomplete' : 'pass';
}

export async function crawl({ url, maxPages = 12, out, launch = {}, navButtons = [] }) {
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 30) throw new Error('Page limit must be an integer from 1 to 30.');
  const start = localTarget(url);
  if (navButtons.length > 8 || navButtons.some(name => typeof name !== 'string' || !name.trim() || name.length > 80)) {
    throw new Error('Use up to eight exact, short navigation labels.');
  }
  const workKey = (href, label) => JSON.stringify([href, label]);
  const seen = new Set();
  const queue = [{ href: start.href, label: null }, ...Array.from(new Set(navButtons), label => ({ href: start.href, label }))];
  const scheduled = new Set(queue.map(({ href, label }) => workKey(href, label)));
  const pages = [];
  const output = await reserveOutput(out);
  const screenshots = join(output, 'screenshots');
  await mkdir(screenshots);
  const browser = await chromium.launch(launch);

  try {
    while (queue.length && seen.size < maxPages) {
      const { href, label } = queue.shift();
      seen.add(workKey(href, label));
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', acceptDownloads: false });
      try {
        const page = await context.newPage();
        const issues = [];
        const add = (check, message) => {
          if (issues.length < 25 && !issues.some(issue => issue.check === check && issue.message === message)) {
            issues.push({ check, message: diagnostic(message) });
          }
        };
        // Do not let the browser follow a server redirect outside the scoped example.
        await context.routeWebSocket('**/*', ws => ws.close());
        await context.route('**/*', async route => {
          const request = route.request();
          const destination = new URL(request.url());
          if (destination.origin !== start.origin || !['GET', 'HEAD'].includes(request.method())) {
            return route.abort();
          }
          try {
            const response = await route.fetch({ maxRedirects: 0, timeout: pageTimeout });
            if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
              if (request.resourceType() === 'document') add('redirect', 'Redirect was not followed.');
              return route.fulfill({ status: 409, contentType: 'text/plain', body: 'Redirect not followed by the QA runner.' });
            }
            if (response.status() >= 400 && !['document', 'image', 'font'].includes(request.resourceType())) {
              add('resource', 'An in-scope resource returned HTTP ' + response.status() + '.');
            }
            return route.fulfill({ response });
          } catch {
            if (request.resourceType() === 'document') add('navigation', 'The document could not be fetched.');
            return route.abort().catch(() => {});
          }
        });
        page.on('pageerror', () => add('browser-error', 'An uncaught JavaScript exception occurred.'));
        let status = null;
        let heading = false;
        let title = '';
        try {
          const response = await page.goto(href, { waitUntil: 'domcontentloaded', timeout: pageTimeout });
          status = response?.status() ?? null;
          if (status === null || status < 200 || status >= 300) add('http', 'Expected a 2xx response; got ' + (status ?? 'none') + '.');
          if (status !== null && status >= 200 && status < 300) {
            if (label) {
              const button = page.getByRole('navigation').getByRole('button', { name: label, exact: true });
              await button.first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
              if (await button.count() !== 1 || !await button.isEnabled() ||
                  !await button.evaluate(el => !el.closest('form') && !['submit', 'reset'].includes(el.getAttribute('type')))) {
                add('navigation-control', 'Approved navigation button was missing, ambiguous or not a plain navigation control.');
              } else {
                await button.click({ timeout: 1500 });
              }
            }
            title = diagnostic(await page.title());
            await page.locator('h1:visible').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
            heading = await page.locator('h1:visible').first().isVisible();
            if (!heading) add('heading', 'No visible level-one heading.');
            for (const link of await discoverLinks(page, start.origin, page.url())) {
              const key = workKey(link, null);
              if (!scheduled.has(key) && scheduled.size < maxPages + 1) {
                scheduled.add(key); queue.push({ href: link, label: null });
              }
            }
            await page.setViewportSize({ width: 390, height: 844 });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)) {
              add('mobile-overflow', 'Content extends horizontally beyond the 390px viewport.');
            }
          }
          await page.screenshot({path: join(screenshots, String(seen.size).padStart(2, '0') + '.png'), timeout: pageTimeout, animations: 'disabled'});
        } catch {
          add('navigation', 'Navigation or rendering did not complete within the check deadline.');
        }
        pages.push({ path: briefPath(href), ...(label ? { view: label } : {}), status, title, hasHeading: heading, issues });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  const truncated = queue.length > 0;
  const status = crawlStatus(pages, truncated);
  const report = {
    scope: start.origin,
    startPath: start.pathname,
    pageLimit: maxPages,
    truncated,
    status,
    passed: status === 'pass',
    pages,
  };
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  const md = [
    '# Browser QA report',
    '',
    '**Result:** ' + report.status.toUpperCase(),
    '**Coverage:** ' + pages.length + ' checks run' + (report.truncated ? ' (page limit reached; discovered checks remain)' : ''),
    '',
    ...pages.flatMap(p => [
      '## ' + JSON.stringify(p.path + (p.view ? ' / ' + p.view : '')),
      '',
      'HTTP: ' + (p.status ?? 'unavailable'),
      ...(p.issues.length ? p.issues.map(i => '- ' + i.check + ': ' + i.message) : ['- Passed the default checks.']),
      '',
    ]),
  ];
  await writeFile(join(output, 'report.md'), md.join('\n'), { flag: 'wx' });
  return report;
}
