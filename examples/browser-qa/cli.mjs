import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { crawl } from './crawler.mjs';
import { planWithCodex } from './plan.mjs';

try {
  const { values } = parseArgs({ options: {
    url: { type: 'string' },
    out: { type: 'string', default: 'output/crawl' },
    'max-pages': { type: 'string', default: '12' },
    codex: { type: 'boolean', default: false },
    nav: { type: 'string', multiple: true, default: [] },
    goal: { type: 'string', default: 'Check navigation, headings, browser errors, and the mobile layout.' },
  } });
  if (!values.url) throw new Error('Pass --url with the loopback URL of the demo app you want to test.');
  const out = resolve(values.out);
  const report = await crawl({
    url: values.url, maxPages: Number(values['max-pages']), out, navButtons: values.nav,
    launch: process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {},
  });
  const issues = report.pages.reduce((count, page) => count + page.issues.length, 0);
  console.log((report.passed ? 'PASS' : 'FAIL') + ': ' + report.pages.length + ' routes, ' + issues + ' findings.');
  console.log('Report: ' + resolve(out, 'report.md'));
  process.exitCode = report.passed ? 0 : 1;
  if (values.codex) {
    try {
      const p = await planWithCodex(report, values.goal, out);
      console.log('Codex proposed ' + p.scenarios.length + ' follow-up scenarios in codex-plan.json.');
    } catch (error) {
      console.error('Browser QA finished; Codex plan not generated: ' + error.message);
      if (report.passed) process.exitCode = 2;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
