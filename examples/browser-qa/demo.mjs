import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { crawl } from './crawler.mjs';
import { startFixture } from './fixture.mjs';
import { planWithCodex } from './plan.mjs';
import { freshOutput, reserveOutput } from './output.mjs';

try {
  const { values } = parseArgs({ options: {
    codex: { type: 'boolean', default: false },
    out: { type: 'string' },
  } });
  const outputs = await reserveOutput(values.out === undefined ? await freshOutput('demo') : resolve(values.out));
  const results = [];
  for (const defect of [false, true]) {
    const lab = await startFixture({ defect });
    try {
      const out = join(outputs, defect ? 'intentional-defects' : 'healthy');
      const report = await crawl({
        url: lab.url, out,
        launch: process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {},
      });
      const issues = report.pages.reduce((sum, page) => sum + page.issues.length, 0);
      console.log((defect ? 'Intentional defects' : 'Healthy') + ': ' + report.status.toUpperCase() + ' across ' + report.pages.length + ' routes, ' + issues + ' findings.');
      results.push({ report, out });
    } finally {
      await lab.close();
    }
  }
  const [healthy, broken] = results;
  const findings = new Set(broken.report.pages.flatMap(p => p.issues.map(i => i.check)));
  if (!healthy.report.passed || healthy.report.pages.length !== 3 || broken.report.status !== 'fail' ||
      broken.report.pages.length !== 4 || !['http', 'heading', 'mobile-overflow', 'browser-error'].every(check => findings.has(check))) {
    throw new Error('Demo did not establish the expected pass/fail behavior.');
  }
  if (values.codex) {
    const plan = await planWithCodex(broken.report,
      'Prioritize regression checks for the missing route and the Orders page on mobile.', broken.out);
    console.log('Codex created ' + plan.scenarios.length + ' follow-up scenarios.');
  }
  console.log('Verified both demo cases. Reports: ' + outputs);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
