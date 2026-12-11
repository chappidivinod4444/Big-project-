import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { runJourney } from './journey.mjs';
import { startJourneyFixture } from './journey-fixture.mjs';
import { freshOutput, reserveOutput } from './output.mjs';

const plan = JSON.parse(await readFile(new URL('./journeys/save-note.json', import.meta.url), 'utf8'));
const output = await reserveOutput(process.argv[2] === undefined ? await freshOutput('journey-demo') : resolve(process.argv[2]));
const launch = process.env.QA_BROWSER_EXECUTABLE ? { executablePath: process.env.QA_BROWSER_EXECUTABLE } : {};

for (const example of [
  { name:'healthy', discardSaves:false, allowWrites:true, plan, status:true, saves:1 },
  { name:'persistence-regression', discardSaves:true, allowWrites:true, plan, status:false, saves:0 },
  { name:'unapproved-write', discardSaves:false, allowWrites:false, plan:{...plan, allowedWrites:[]}, status:false, saves:0 },
]) {
  const app = await startJourneyFixture({discardSaves:example.discardSaves});
  try {
    const result=await runJourney({url:app.url,plan:example.plan,allowWrites:example.allowWrites,out:join(output,example.name),launch});
    assert.equal(result.passed,example.status,example.name);
    assert.equal(app.savedCount(),example.saves,example.name);
    assert.ok(result.screenshot);
    const failed = result.steps.find(step => step.status === 'failed');
    if(example.name==='persistence-regression') {
      assert.equal(failed?.step,7);
      assert.deepEqual(result.policy,[]);
    }
    if(example.name==='unapproved-write') assert.ok(result.policy.includes('Unapproved POST request blocked.'));
    console.log(example.name + ': ' + (result.passed ? 'PASS' : 'EXPECTED FAILURE at step ' + failed?.step));
  } finally { await app.close(); }
}
console.log('Verified successful persistence, detected its regression, and blocked an unauthorized write. Reports: ' + output);
