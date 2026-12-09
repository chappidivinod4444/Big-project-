import assert from 'node:assert/strict';
import test from 'node:test';
import { validateJourney, requestAllowed } from './journey.mjs';

const plan = {
  version:1,name:'Local notes',
  steps:[{action:'goto',path:'/'},{action:'expectVisible',role:'heading',name:'Project Notes'}],
};
test('accepts a bounded, observable journey and rejects executable or arbitrary selector steps', () => {
  assert.equal(validateJourney(plan).steps.length,2);
  for(const step of [
    {action:'evaluate',value:'untrusted'},
    {action:'click',role:'button',name:'Save',selector:'button'},
    {action:'goto',path:'https://example.org/'},
    {action:'goto',path:'//example.org/'},
    {action:'goto',path:'/notes/%2e%2e/help'},
    {action:'goto',path:'/notes/../help'},
  ]) assert.throws(()=>validateJourney({...plan,steps:[step,...plan.steps]}));
  assert.throws(()=>validateJourney({...plan,steps:[{action:'goto',path:'/'},{action:'reload'}]}),/assertion/);
});
test('a plan with mutations needs exact POST paths and operator opt-in', () => {
  const input={...plan,allowedWrites:[{method:'POST',path:'/api/notes'}]};
  assert.throws(()=>validateJourney(input),/--allow-writes/);
  assert.ok(validateJourney(input,true).writes.has('/api/notes'));
  assert.throws(()=>validateJourney({...plan,allowedWrites:[{method:'POST',path:'/api/*'}]},true));
  assert.throws(()=>validateJourney({...plan,allowedWrites:[{method:'DELETE',path:'/api/notes'}]},true));
});
test('request policy blocks cross-origin, unlisted, query-bearing, and other write methods', () => {
  const origin='http://127.0.0.1:8123';
  const writes=new Set(['/api/notes']);
  assert.equal(requestAllowed(origin,origin+'/assets/app.js','GET',writes),true);
  assert.equal(requestAllowed(origin,origin+'/api/notes','POST',writes),true);
  for (const [url,method] of [
    ['http://127.0.0.1:8124/api/notes','POST'],
    ['https://example.org/','GET'],
    [origin+'/api/notes?change=1','POST'],
    [origin+'/api/other','POST'],
    [origin+'/api/notes','PUT'],
  ]) assert.equal(requestAllowed(origin,url,method,writes),false);
});
