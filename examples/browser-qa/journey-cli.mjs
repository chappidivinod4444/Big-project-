import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runJourney } from './journey.mjs';

try {
  const { values } = parseArgs({ options: {
    url: { type: 'string' }, plan: { type: 'string' },
    out: { type: 'string', default: 'output/journey' },
    'allow-writes': { type: 'boolean', default: false },
  } });
  if (!values.url || !values.plan) throw new Error('Pass --url for an owned loopback test app and --plan for a local journey JSON file.');
  const plan = JSON.parse(await readFile(values.plan, 'utf8'));
  const out = resolve(values.out);
  const result = await runJourney({ url: values.url, plan, allowWrites: values['allow-writes'], out,
    launch: process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {} });
  console.log((result.passed ? 'PASS' : 'FAIL') + ': ' + result.steps.filter(s => s.status === 'passed').length + '/' + result.plannedSteps + ' steps passed.');
  console.log('Report: ' + resolve(out, 'journey.md'));
  process.exitCode = result.passed ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
