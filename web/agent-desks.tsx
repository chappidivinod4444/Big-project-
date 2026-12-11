import { useState } from 'react';
import type { WorkItem } from '../src/portfolio.ts';
import { browserQaRunCount } from './run-activity.tsx';
import './agent-desks.css';

export type DeskView = 'sales' | 'engineering' | 'activity' | 'lab';
type Icon = 'sales' | 'manager' | 'engineering' | 'qa' | 'release';
type Desk = {
  id: Icon; team: string; title: string; purpose: string; count: number | null; countLabel: string;
  inbox: string; update: string; handoff: string; files: string; path: DeskView; action: string;
  records?: WorkItem[];
};

const icons: Record<Icon, string> = {
  sales: 'M4 16l5-5 4 4 7-8 M15 7h5v5',
  manager: 'M12 3v4 M5 10h14 M5 10v6 M19 10v6 M12 7v9 M3 16h4v4H3z M10 16h4v4h-4z M17 16h4v4h-4z',
  engineering: 'M9 6l-5 6 5 6 M15 6l5 6-5 6 M13 5l-2 14',
  qa: 'M8 3h8 M9 3v7l-5 8a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-5-8V3 M7 15h10',
  release: 'M4 13h5l2-2 3 3 2-2h4 M5 5h14l2 4v10H3V9z',
};

function desksFor(items: readonly WorkItem[]): Desk[] {
  const sales = items.filter(item => item.department === 'sales');
  const engineering = items.filter(item => item.department === 'engineering');
  const linked = engineering.filter(item => item.sourceId);
  const approved = new Set(linked.map(item => item.sourceId));
  const format = (item: WorkItem | undefined, fallback: string) =>
    item ? 'Latest: ' + item.title + ' · ' + new Date(item.createdAt).toLocaleDateString() : fallback;
  return [
    { id:'sales', team:'CUSTOMER TEAM', title:'Sales desk', purpose:'Collect customer needs and route product requests with approval.',
      count:sales.length, countLabel:sales.length === 1 ? 'saved request' : 'saved requests', inbox:'Lead research and customer requests.',
      update:format(sales[0], 'No Sales request has been recorded yet.'),
      handoff:approved.size + ' requests linked to Engineering.', files:'The original request and its written details.',
      path:'sales', action:'Open Sales queue', records:sales },
    { id:'manager', team:'COORDINATION', title:'Team manager desk', purpose:'Trace which Sales requests were approved for Engineering.',
      count:linked.length, countLabel:linked.length === 1 ? 'approved handoff' : 'approved handoffs', inbox:'Approved transfers between the two teams.',
      update:format(linked[0], 'No approved transfer has been recorded yet.'),
      handoff:'An approved Sales request is copied once and keeps a link to its source.',
      files:'The original Sales record and the matching Engineering record.',
      path:'activity', action:'Open handoff history', records:linked },
    { id:'engineering', team:'PRODUCT TEAM', title:'Developer desk', purpose:'Review direct intake and approved work from Sales.',
      count:engineering.length, countLabel:engineering.length === 1 ? 'queued item' : 'queued items', inbox:'Engineering tasks and approved requests from Sales.',
      update:format(engineering[0], 'No Engineering item has been recorded yet.'),
      handoff:'Queued work is not marked as running. The hosted app cannot start the Codex runner.',
      files:'Task details and the link to Sales, when supplied. Local CLI proposals are separate.',
      path:'engineering', action:'Open Engineering queue', records:engineering },
    { id:'qa', team:'INDEPENDENT TESTING', title:'QA desk', purpose:'Inspect actual browser results with the evidence that supports them.',
      count:browserQaRunCount, countLabel:'archived runs', inbox:'The Agent Office smoke test and three Browser QA demo reports. These are archived, not live runs.',
      update:'Archived: four Agent Office views checked with no findings.',
      handoff:'The demo regression and the unapproved write are recorded separately, not filed as Agent Office bugs.',
      files:'Downloadable JSON reports and the standalone Browser QA project.',
      path:'activity', action:'Open completed QA runs' },
    { id:'release', team:'APPROVAL GATE', title:'Release desk', purpose:'See what a test result and human approval mean for release.',
      count:null, countLabel:'Simulation only', inbox:'Workflow Lab scenarios, not production releases.',
      update:'No live deployment runner is connected to this desk.', handoff:'The lab demonstrates that failed checks block release and passing checks still require approval.',
      files:'The simulated event sequence and its release decision.',
      path:'lab', action:'Open Workflow Lab' },
  ];
}

export function AgentDesks({ items, loading, loadError, open }: {
  items: readonly WorkItem[]; loading: boolean; loadError: string; open: (view: DeskView) => void;
}) {
  const [selected, select] = useState<Icon>('sales');
  const desks = desksFor(items);
  const desk = desks.find(row => row.id === selected) ?? desks[0];
  const unknown = (loading || loadError) && desk.id !== 'qa' && desk.id !== 'release';

  return <>
    <section className="panel desks-floor" aria-label="Office floor">
      <div className="desks-floor-heading"><div><span className="eyebrow">OFFICE FLOOR</span>
        <h2>Which desk do you want to visit?</h2>
        <p className="muted">Open a desk to see what’s in its queue, where work goes next, and what evidence is available.</p>
      </div><span className="badge">5 role desks</span></div>
      <div className="desks-grid">
        {desks.map(row => <button type="button" className={'desk-tile desk-' + row.id} key={row.id}
          aria-pressed={row.id === desk.id} aria-controls="selected-agent-desk" onClick={() => select(row.id)}>
          <span className="desk-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[row.id]} /></svg></span>
          <span className="desk-team">{row.team}</span><strong>{row.title}</strong>
          <span className="desk-count">{row.count === null ? row.countLabel :
            (loading || loadError) && row.id !== 'qa' ? 'Waiting for queue' : row.count + ' ' + row.countLabel}</span>
        </button>)}
      </div>
    </section>
    <section className="panel desk-detail" id="selected-agent-desk" aria-label={desk.title + ' details'}>
      <div className="desks-floor-heading"><div><span className="eyebrow">{desk.team}</span>
        <h2>{desk.title}</h2><p className="muted">{desk.purpose}</p></div>
        <button type="button" className="primary" onClick={() => open(desk.path)}>{desk.action}</button></div>
      <div className="desk-trays">
        <div><span className="desk-team">01 · INBOX</span><h3>What comes in</h3><p>{desk.inbox}</p></div>
        <div><span className="desk-team">02 · LAST ACTIVITY</span><h3>What happened</h3>
          <p>{unknown ? (loadError ? 'Queue could not be loaded.' : 'Loading the queue…') : desk.update}</p></div>
        <div><span className="desk-team">03 · HANDOFF</span><h3>Where it goes</h3><p>{unknown ? 'Queue details unavailable.' : desk.handoff}</p></div>
        <div><span className="desk-team">04 · FILES & EVIDENCE</span><h3>What’s on the desk</h3><p>{desk.files}</p></div>
      </div>
      {!unknown && desk.records && desk.records.length > 0 && <div className="desk-records">
        <h3>Recently added</h3><ul>{desk.records.slice(0, 3).map(item => <li key={item.id}>
          <strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}
        </li>)}</ul>
      </div>}
    </section>
    <p className="desk-footnote">Desks show saved records. Workflow Lab events are simulations, not live agent conversations.</p>
  </>;
}
