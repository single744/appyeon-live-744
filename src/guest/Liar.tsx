import { useEffect, useState } from 'react';
import { Check, ChevronRight, Eye, EyeOff, MessagesSquare, Speech, VenetianMask, Shuffle } from 'lucide-react';
import type { LiarRound, Room } from '../../shared/types';
import { ApiError } from '../lib/net';
import { now, useTick } from '../lib/util';
import { Btn, Toggle, confirm, toast } from '../ui/kit';
import { call, g } from './state';
import { close, gameError, openGames } from './game';
import '../styles/liar.css';

const topics = ['랜덤', '음식', '동물', '장소', '직업', '스포츠', '물건', '여행', '과일', '일상', '디저트'];
const phases = {
  waiting: '참가자 모집',
  ready: '역할 확인',
  clue: '힌트',
  discuss: '자유 토론',
  vote: '비밀 투표',
  guess: '마지막 기회',
  done: '결과 보기',
};
const label = (room: Room, id?: string) => {
  const w = room.who.find((w) => w.id === id);
  return w ? w.t + '번 · ' + w.nick : '참가자';
};
const left = (x: LiarRound) => Math.max(0, Math.ceil((x.until - now()) / 1000));
const modeName = (x: LiarRound) => (x.mode === 'talk' ? '직접 대화' : '채팅');
type Props = { room: Room; x: LiarRound };

function useAction(room: Room) {
  const [busy, set] = useState(false);
  async function run(data: Omit<import('./state').LiarRequest, 'r' | 'game'>, ok?: () => void) {
    if (busy) return;
    set(true);
    try {
      await call('gameLiar', { ...data, r: room.id, game: room.liar?.game });
      ok?.();
    } catch (e) {
      toast(e instanceof ApiError && e.code === 'changed' ? '게임 상태가 바뀌었어요. 현재 차례를 확인해 주세요.' : gameError(e), { tone: 'red' });
    } finally {
      set(false);
    }
  }
  return { busy, run };
}

export function LiarEntry({ start }: { start: () => void }) {
  return (
    <button type="button" className="lr-entry" onClick={start}>
      <span className="lr-mark">
        <VenetianMask size={32} />
      </span>
      <span>
        라이어 게임<small>3~8명 · 채팅 또는 직접 대화</small>
      </span>
      <ChevronRight size={20} />
    </button>
  );
}

export function LiarSetup({ room, back, started }: { room: Room; back: () => void; started: () => void }) {
  const [topic, choose] = useState('랜덤');
  const [mode, change] = useState<'chat' | 'talk'>('chat');
  const [reveal, toggle] = useState(true);
  const { busy, run } = useAction(room);
  return (
    <div className="lr">
      <p>한 명만 제시어를 몰라요. 한 사람씩 힌트를 주고 누가 라이어인지 맞혀 보세요.</p>
      <h3>제시어 주제</h3>
      <div className="lr-topics">
        {topics.map((t) => (
          <button type="button" key={t} aria-pressed={topic === t} onClick={() => choose(t)}>
            {t === '랜덤' && <Shuffle size={15} />}
            {t}
          </button>
        ))}
      </div>
      {topic === '랜덤' ? (
        <Toggle
          on={reveal}
          set={toggle}
          label="라이어에게 주제 공개"
          note={reveal ? '주제만 알려주고 제시어는 숨겨요.' : '주제와 제시어를 모두 숨겨요.'}
        />
      ) : (
        <p>선택한 주제는 라이어도 볼 수 있어요.</p>
      )}
      <h3>진행 방식</h3>
      <div className="lr-pair">
        <button type="button" aria-pressed={mode === 'chat'} onClick={() => change('chat')}>
          <MessagesSquare size={19} />
          채팅
        </button>
        <button type="button" aria-pressed={mode === 'talk'} onClick={() => change('talk')}>
          <Speech size={19} />
          직접 대화
        </button>
      </div>
      <p>
        {mode === 'chat'
          ? '힌트가 이 단체방에 전송돼요. 토론도 채팅으로 해 주세요.'
          : '마주 보고 말로 힌트를 주세요. 마이크는 사용하지 않아요.'}{' '}
        투표는 각자 휴대폰에서 해요.
      </p>
      <Btn big busy={busy} onClick={() => run({ op: 'create', topic, mode, reveal }, started)}>
        이 방에 참가 요청 보내기
      </Btn>
      <button type="button" className="lr-back" onClick={back}>
        게임 목록
      </button>
    </div>
  );
}

export function LiarBanner({ room, x }: Props) {
  useTick(1000);
  const me = g((s) => s.me.id);
  const who = x.players[x.turn];
  const caption =
    x.phase === 'clue'
      ? who === me
        ? '내 차례'
        : label(room, who) + ' 차례'
      : x.phase === 'waiting'
        ? x.players.includes(me)
          ? '참가 ' + x.players.length + '명'
          : '참여하기'
        : phases[x.phase];
  return (
    <button type="button" className="lr-banner" onClick={() => openGames(room.id)}>
      <VenetianMask size={22} />
      <b>라이어</b>
      <span aria-live="polite">{caption}</span>
      {x.phase !== 'done' && <time>{left(x)}초</time>}
      <ChevronRight size={16} />
    </button>
  );
}

function Secret({ x }: { x: LiarRound }) {
  const [shown, show] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const hide = () => show(false);
    const t = setTimeout(hide, 5000);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [shown]);
  return (
    <button type="button" className="lr-secret" aria-expanded={shown} onClick={() => show(!shown)}>
      {shown ? <EyeOff size={21} /> : <Eye size={21} />}
      <span>
        {shown ? (x.role === 'liar' ? '라이어' : x.word) : '내 역할 확인'}
        <small>
          {shown
            ? (x.topic ? '주제 · ' + x.topic : '주제 비공개') + (x.role === 'citizen' ? '   /   시민' : '')
            : '나만 보이게 눌러 주세요 · 5초 후 숨김'}
        </small>
      </span>
    </button>
  );
}

function Answer({ guess, busy, send }: { guess: boolean; busy: boolean; send: (s: string) => void }) {
  const [v, edit] = useState('');
  const title = guess ? '제시어 맞히기' : '단체방에 힌트 보내기';
  return (
    <form
      className="lr-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim() && !busy) send(v.trim());
      }}
    >
      <input
        aria-label={title}
        placeholder={guess ? '제시어 입력 · 한 번만 가능' : '제시어를 빼고 짧게 설명해 주세요'}
        value={v}
        onChange={(e) => edit(e.target.value)}
        maxLength={guess ? 40 : 80}
        autoComplete="off"
      />
      <Btn big type="submit" busy={busy} disabled={!v.trim()}>
        {title}
      </Btn>
    </form>
  );
}

function Hints({ room, x }: Props) {
  const list = g((s) => s.logs[room.id]?.list);
  const hints = list?.filter((m) => x.hints?.includes(m.id) && !m.del);
  if (!hints?.length) return null;
  return (
    <div className="lr-hints">
      {hints.map((m) => (
        <p key={m.id}>
          <b>{m.who?.nick}</b>
          {m.b.replace(/^힌트 \d+ · /, '')}
        </p>
      ))}
    </div>
  );
}

export function LiarPanel({ room, x, menu }: Props & { menu: (again: boolean) => void }) {
  useTick(1000);
  const me = g((s) => s.me.id);
  const { busy, run } = useAction(room);
  const [target, pick] = useState('');
  const { players, phase, turn } = x;
  const host = me === x.host,
    mine = players.includes(me),
    chat = x.mode === 'chat',
    n = players.length;
  const who = players[turn],
    myTurn = who === me;
  const cancel = async () => {
    if (
      await confirm({
        title: '게임을 취소할까요?',
        body: '이 방의 라이어 게임이 종료돼요.',
        yes: '게임 취소',
        no: '계속하기',
        danger: true,
      })
    )
      void run({ op: 'cancel' }, close);
  };
  const result = {
    tie: '최다 득표자가 여러 명이라 라이어가 살아남았어요.',
    escape: '다른 사람이 지목됐어요.',
    correct: '라이어가 제시어를 맞혀 역전했어요.',
    miss: '라이어가 제시어를 맞히지 못했어요.',
  };
  return (
    <div className="lr">
      <div className="lr-status">
        <b>{phases[phase]}</b> · {modeName(x)}
        <span>{phase === 'done' ? n + '명' : left(x) + '초'}</span>
      </div>
      {phase === 'waiting' ? (
        <>
          <h2>{x.topic ?? '랜덤 주제'}</h2>
          <p>
            {x.reveal ? '라이어도 주제를 볼 수 있어요.' : '라이어는 주제도 몰라요.'}{' '}
            {chat ? '차례대로 단체방에 힌트를 보내세요.' : '순서에 맞춰 말로 설명해 주세요.'}
          </p>
          <div className="lr-roster">
            {players.map((id) => (
              <span key={id}>
                {label(room, id)}
                {id === x.host ? ' · 방장' : ''}
              </span>
            ))}
          </div>
          {host ? (
            <Btn big busy={busy} disabled={n < 3} onClick={() => run({ op: 'start' })}>
              {n < 3 ? 3 - n + '명 더 필요해요' : n + '명으로 시작'}
            </Btn>
          ) : (
            <Btn big busy={busy} tone={mine ? 'line' : 'lemon'} onClick={() => run({ op: mine ? 'leave' : 'join' })}>
              {mine ? '참가 취소' : '참가하기'}
            </Btn>
          )}
        </>
      ) : phase === 'done' ? (
        <>
          <div className="lr-result">
            <VenetianMask size={38} />
            <h2>{x.result === 'miss' ? '시민' : '라이어'} 승리</h2>
            <p>{x.result && result[x.result]}</p>
          </div>
          <div className="lr-score">
            <p>
              라이어 <b>{label(room, x.spy)}</b>
            </p>
            <p>
              {x.topic} <b>{x.word}</b>
            </p>
          </div>
          <div className="lr-roster">
            {players.map((id, i) => (
              <span key={id}>
                {label(room, id)} · {x.totals?.[i]}표
              </span>
            ))}
          </div>
          <Btn big onClick={() => menu(true)}>
            한 판 더
          </Btn>
          <button type="button" className="lr-back" onClick={() => menu(false)}>
            다른 게임 고르기
          </button>
        </>
      ) : !mine ? (
        <p>이미 게임이 시작됐어요. 다음 판에 참여해 주세요.</p>
      ) : (
        <>
          {phase !== 'guess' && <Secret key={phase} x={x} />}
          {phase === 'ready' && (
            <>
              <h2>각자 역할을 확인해 주세요</h2>
              <p>같은 제시어를 받은 시민들 사이에 라이어가 한 명 있어요. 들켜도 제시어를 맞히면 역전할 수 있어요.</p>
              <Btn big disabled={x.sent} busy={busy} onClick={() => run({ op: 'ready' })}>
                {x.sent ? '다른 참가자를 기다려요' : '준비 완료'} · {x.count}/{n}
              </Btn>
            </>
          )}
          {phase === 'clue' && (
            <>
              <h2>
                {myTurn ? '내 차례예요' : label(room, who) + '님 차례'}{' '}
                <small>
                  {turn + 1}/{n}
                </small>
              </h2>
              {myTurn ? (
                chat ? (
                  <Answer guess={false} busy={busy} send={(text) => run({ op: 'clue', text })} />
                ) : (
                  <>
                    <p>제시어를 직접 말하지 말고 한 문장으로 설명해 주세요.</p>
                    <Btn big busy={busy} onClick={() => run({ op: 'clue' })}>
                      설명 완료
                    </Btn>
                  </>
                )
              ) : (
                <p>
                  {chat ? '힌트를 기다리고 있어요.' : '설명을 잘 들어 보세요.'}{' '}
                  {players[turn + 1] ? '다음은 ' + label(room, players[turn + 1]) + '님이에요.' : '다음은 자유 토론이에요.'}
                </p>
              )}
            </>
          )}
          {phase === 'discuss' && (
            <>
              <h2>누가 라이어일까요?</h2>
              <p>
                {chat ? '단체방에서 이야기한 뒤 위쪽 배너를 눌러 돌아오세요.' : '서로의 설명을 떠올리며 자유롭게 이야기하세요.'} 시간이
                끝나면 투표가 열려요.
              </p>
              {chat && (
                <Btn big onClick={close}>
                  채팅으로 토론하기
                </Btn>
              )}
              {host && (
                <Btn tone="line" busy={busy} onClick={() => run({ op: 'voteStart' })}>
                  지금 투표 시작
                </Btn>
              )}
            </>
          )}
          {phase === 'vote' && (
            <>
              <h2>
                {x.sent ? '투표했어요' : '라이어를 지목하세요'}{' '}
                <small>
                  {x.count}/{n}
                </small>
              </h2>
              <p>최다 득표자가 동점이면 라이어가 이겨요.</p>
              {!x.sent && (
                <>
                  <div className="lr-options">
                    {players
                      .filter((id) => id !== me)
                      .map((id) => (
                        <button type="button" key={id} aria-pressed={target === id} onClick={() => pick(id)}>
                          {label(room, id)}
                          {target === id && <Check size={18} />}
                        </button>
                      ))}
                  </div>
                  <Btn big busy={busy} disabled={!target} onClick={() => run({ op: 'vote', target })}>
                    투표 확정
                  </Btn>
                </>
              )}
            </>
          )}
          {phase === 'guess' &&
            (x.role === 'liar' ? (
              <>
                <h2>마지막 역전 기회</h2>
                <p>시민들이 받은 제시어를 맞혀 보세요.</p>
                <Answer guess busy={busy} send={(text) => run({ op: 'guess', text })} />
              </>
            ) : (
              <>
                <h2>라이어를 찾았어요</h2>
                <p>라이어가 제시어를 추측하고 있어요. 정답은 잠시만 비밀로 해 주세요.</p>
              </>
            ))}
          {chat && <Hints room={room} x={x} />}
        </>
      )}
      {host && ['waiting', 'ready', 'clue', 'discuss'].includes(phase) && (
        <button type="button" className="lr-back" disabled={busy} onClick={cancel}>
          게임 취소
        </button>
      )}
    </div>
  );
}
