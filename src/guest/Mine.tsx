import { useState } from 'react';
import { LiveAv } from './ui';
import type { Room, RoomOffer } from '../../shared/types';
import { clock, useTick, now } from '../lib/util';
import { Btn, oops } from '../ui/kit';
import { StaffFace } from '../ui/Thread';
import { Title } from './Shell';
import { Faces } from './RoomView';
import { call, g, openRoom, others, titleOf, type RoomS } from './state';

const line = (r: Room, me: string) => {
  if (r.liar?.phase === 'waiting') return '라이어 게임 · 참가자 모집 중';
  if (r.liar && r.liar.phase !== 'done') return '라이어 게임 진행 중';
  const m = r.last;
  if (!m) return '대화를 시작해 보세요';
  if (m.del) return '지운 글이에요';
  const b = m.k === 'cheers' ? '짠!' : m.b;
  return m.who?.id === me ? `나: ${b}` : b;
};

export function Mine() {
  const offers = g(s=>s.offers);
  const rooms = g((s) =>
    Object.values(s.rooms)
      .filter((r) => r.k === 'dm')
      .sort((a, b) => b.at - a.at),
  );
  const staff = g((s) => Object.values(s.rooms).find((r) => r.k === 'staff'));
  const me = g((s) => s.me.id);
  return (
    <>
      <Title t="내 대화" />
      <div className="page talks">
        {offers.map(o=><Invitation key={o.id} offer={o}/>)}
        {staff?.last?.k === 'staff' && <button type="button" className="talk staff" onClick={() => openRoom(staff.id)}>
          <StaffFace size={52} />
          <span>
            <b>매장 안내</b>
            <small>{line(staff, me)}</small>
          </span>
          <End r={staff} />
        </button>}
        {rooms.map((r) => (
          <Talk key={r.id} r={r} />
        ))}
        {!rooms.length && !offers.length && staff?.last?.k !== 'staff' && (
          <div className="blank">
            <img src="/art/hello.webp" width={134} alt="" />
            <p>아직 대화가 없어요</p>
            <small>프로필을 누르면 대화를 시작할 수 있어요.</small>
            <Btn tone="white" onClick={() => g.set({ tab: 'table' })}>
              테이블 둘러보기
            </Btn>
          </div>
        )}
      </div>
    </>
  );
}

function Talk({ r }: { r: RoomS }) {
  const me = g((s) => s.me.id);
  const title = g((s) => titleOf(s, r));
  const list = g((s) => others(s, r));
  const fresh = !r.open && r.from !== me && !r.end;
  return (
    <button type="button" className={`talk ${r.end ? 'over' : ''}`} onClick={() => openRoom(r.id)}>
      <Faces list={list} size={52} />
      <span>
        <b>{title}</b>
        <small>
          {fresh && <em>새로 온 대화</em>}
          {r.end ? (r.end === 'gone' ? '상대 테이블이 자리를 떠났어요' : '상대가 대화를 나갔어요') : line(r, me)}
        </small>
      </span>
      <End r={r} />
    </button>
  );
}

function End({ r }: { r: RoomS }) {
  useTick(60_000);
  return (
    <span className="when">
      <time>{clock(r.last?.at ?? r.at)}</time>
      {r.unread > 0 && <b className="cnt">{r.unread > 99 ? '99+' : r.unread}</b>}
    </span>
  );
}

function Invitation({offer}: {offer:RoomOffer}){
  const [busy,setBusy]=useState(false);
  useTick(1000);
  const left=Math.max(0,Math.ceil((offer.until-now())/1000));
  async function respond(accept:boolean){
    setBusy(true);
    try{
      const room=await call('respondInvite',{id:offer.id,accept});
      g.set(s=>({offers:s.offers.filter(x=>x.id!==offer.id),rooms:room?{...s.rooms,[room.id]:s.rooms[room.id]??room}:s.rooms}));
      if(room)openRoom(room.id);
    }catch(e){oops(e)}finally{setBusy(false)}
  }
  if(!left)return null;
  return <article className="invite-card">
    <div><LiveAv who={offer.by} size={44}/><div>
      <strong>{offer.by.t}번 · {offer.by.nick}님의 초대</strong>
      <p>{offer.tables.join('·')}번 테이블 · 대화 중 {offer.count}명</p>
    </div><time>{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</time></div>
    <footer><Btn tone="white" disabled={busy} onClick={()=>void respond(false)}>거절</Btn>
    <Btn disabled={busy} onClick={()=>void respond(true)}>수락하고 입장</Btn></footer>
  </article>;
}
