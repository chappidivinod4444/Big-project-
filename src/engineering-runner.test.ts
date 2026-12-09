import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { EngineeringRunner, codexBlocker, scopeAllows } from './engineering-runner.ts';
import type { WorkItem } from './portfolio.ts';

const item: WorkItem = {
  id: 'example-item', title: 'Browser QA improvements', detail: 'Add an authored journey.',
  department: 'engineering', sourceId: null, createdAt: new Date().toISOString(),
};
const git = (cwd:string, ...args:string[]) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim();

test('Browser QA scope excludes sibling paths, traversal, and environment files', () => {
  assert.equal(scopeAllows('examples/browser-qa/journey.mjs'),true);
  for (const path of ['src/server.ts','examples/browser-qa/../private','examples/browser-qa/.env.local','examples/browser-qa-other/journey.mjs']) {
    assert.equal(scopeAllows(path),false,path);
  }
});

test('an unsupported nested host is recorded as a sandbox blocker', () => {
  assert.match(codexBlocker('app-server socket directory must be a user-owned directory with mode 0700', false),/could not start its own sandbox/);
  assert.match(codexBlocker('Read-only file system', false),/read-only/);
  assert.match(codexBlocker('usage limit', false),/usage limit/);
});

test('a real Git worktree check records exit status without changing the source checkout', { timeout: 20000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'engineering fixture with spaces '));
  const db = new DatabaseSync(':memory:');
  try {
    git(root, 'init');
    git(root, 'config', 'user.name', 'Fixture');
    git(root, 'config', 'user.email', 'fixture@example.invalid');
    await mkdir(join(root,'src'));
    const file = join(root, 'src', 'workflow.test.ts');
    for (const name of ['workflow','portfolio','server']) {
      await writeFile(join(root,'src',name + '.test.ts'), "import test from 'node:test'; test('fixture passes', () => {});\n");
    }
    await writeFile(join(root,'package.json'), '{"type":"module"}');
    git(root,'add','.');
    git(root,'commit','-m','Committed fixture');
    const head=git(root,'rev-parse','HEAD');
    const runner=new EngineeringRunner(db,root,join(root,'artifacts'));
    const pass=await runner.run(item,'verify');
    assert.equal(pass.commit,head);
    assert.equal(pass.status,'passed');
    assert.equal(pass.exitCode,0);
    assert.equal(pass.workspaceRetained,false);
    assert.equal(git(root,'status','--porcelain'),'');
    assert.equal(git(root,'worktree','list','--porcelain').split('\n').filter(line=>line.startsWith('worktree ')).length,1);
    assert.equal((await runner.run(item,'codex')).status,'blocked');
    assert.equal(await runner.patch(pass.id),null);

    await writeFile(file,"import test from 'node:test'; test('deliberate failure', () => { throw new Error('fixture'); });\n");
    git(root,'add','.');
    git(root,'commit','-m','Deliberately failing fixture');
    const fail=await runner.run(item,'verify');
    assert.equal(fail.status,'failed');
    assert.equal(fail.exitCode,1);
    assert.equal(fail.commit,git(root,'rev-parse','HEAD'));
    assert.equal(runner.list().length,3);
    assert.equal(git(root,'status','--porcelain'),'');
  } finally { db.close(); await rm(root,{recursive:true,force:true}); }
});
