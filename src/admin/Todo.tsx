import { Bell } from 'lucide-react';
import type { Report } from '../../shared/types';
import { ago, useTick } from '../lib/util';
import { Icon } from '../ui/icons';
import { Head } from './bits';
import { Hand, PLACE } from './Panel';
import { a, hands, isOpen, openReports } from './state';
import { useStill } from './still';

/** 미처리 요청 목록 */
export function Inbox() {
  useTick(20_000);
  const waits = hands(a((s) => s.handovers.filter(isOpen))).map((h) => `h${h.k}`);
  // 기존 행 위치 유지를 위한 접수 순 정렬
  const rest = a((s) =>
    openReports(s).map((r) => [r.at, `r${r.id}`] as const)
      .sort((x, y) => x[0] - y[0])
      .map((x) => x[1]),
  );
  const ids = [...waits, ...rest];
  const { list, on } = useStill(ids);
  return (
    <section className="inbox">
      <h2>대기 중인 요청 {!!ids.length && <b className="cnt">{ids.length}</b>}</h2>
      {!list.length && (
        <div className="calm">
          <Bell size={26} strokeWidth={1.6} />
          <p>대기 중인 요청이 없어요</p>
          <small>신고와 자리 확인 요청을 알려 드려요.</small>
        </div>
      )}
      <div {...on}>
        {list.map(({ id, gone }) => (
          <div key={id}>
            <Line k={id[0]!} id={id.slice(1)} gone={!!gone} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Line({ k, id, gone }: { k: string; id: string; gone: boolean }) {
  const report = a((s) => (k === 'r' ? s.reports.find((r) => r.id === id) : undefined));
  const list = a((s) => (k === 'h' ? s.handovers.filter((h) => isOpen(h) !== gone) : []));
  const h = hands(list).find((x) => x.k === id);
  if (report) return <ReportRow r={report} gone={gone} />;
  return h ? <Hand h={h} gone={gone} /> : null;
}

function ReportRow({ r, gone }: { r: Report; gone?: boolean }) {
  const on = a((s) => s.sel?.k === 'report' && s.sel.id === r.id);
  return (
    <div className={`req ${gone ? 'hot fin' : r.done ? 'old' : 'hot'} ${on ? 'on' : ''}`}>
      <button type="button" onClick={() => a.set({ sel: { k: 'report', id: r.id } })}>
        <span className="sirenbox">
          <Icon i="siren" />
        </span>
        <span>
          <b>신고: {r.why}</b>
          <small>
            {r.target ? `${r.target.t}테이블(${r.target.nick})` : PLACE[r.place]} · {r.done ? r.done.act : ago(r.at)}
          </small>
        </span>
      </button>
    </div>
  );
}

export function Todo() {
  useTick(20_000);
  const done = a((s) => s.reports.filter((r) => r.done).sort((x, y) => y.at - x.at));
  return (
    <div className="page">
      <Head t="요청 관리" />
      <div>
        <Inbox />
        {!!done.length && (
          <section className="inbox past">
            <h2>처리한 신고</h2>
            {done.map((r) => (
              <ReportRow key={r.id} r={r} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
