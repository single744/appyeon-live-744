// 제시어와 배역은 서버에만 보관하고 각 참가자에게 필요한 정보만 전송한다.
const words = {
  음식: '떡볶이 삼겹살 마라탕 치킨 곱창 김밥 탕수육 냉면 비빔밥 파스타 돈가스 붕어빵 초밥 김치찌개 짜장면 햄버거 피자 라면 닭발 감자튀김',
  동물: '고양이 강아지 사자 호랑이 기린 코끼리 펭귄 판다 코알라 다람쥐 캥거루 토끼 악어 돌고래 문어 수달 물개 공작새 박쥐 하마',
  장소: '편의점 영화관 놀이공원 공항 지하철 헬스장 도서관 응급실 해수욕장 미용실 찜질방 수영장 노래방 야구장 경찰서 대학교 캠핑장 백화점 동물원 카페',
  직업: '소방관 의사 요리사 경찰관 교사 가수 변호사 배우 약사 운전기사 미용사 군인 사진작가 기자 만화가 바리스타 심판 조종사 마술사 운동선수',
  스포츠:
    '축구 야구 농구 배구 탁구 테니스 골프 수영 유도 스키 복싱 양궁 쇼트트랙 배드민턴 펜싱 역도 태권도 볼링 서핑 컬링',
  물건: '우산 이어폰 휴대폰 냉장고 소파 마우스 칫솔 베개 시계 선풍기 충전기 지갑 리모컨 의자 전자레인지 텀블러 자전거 거울 휴지통 노트북',
  여행: '여권 캐리어 비행기 기차 호텔 면세점 렌터카 기념품 수영복 선글라스 선크림 지도 모래사장 야시장 택시 환전소 유람선 게스트하우스 온천 배낭',
  과일: '사과 바나나 수박 포도 귤 망고 복숭아 키위 파인애플 딸기 자두 레몬 배 체리 감 블루베리 자몽 두리안 멜론 석류',
  일상: '알람 지각 낮잠 퇴근 야근 시험 생일 방학 월급 세탁 설거지 청소 이사 소개팅 택배 배달 산책 샤워 다이어트 회식',
  디저트:
    '마카롱 아이스크림 푸딩 케이크 빙수 크로플 약과 도넛 초콜릿 쿠키 탕후루 젤리 호떡 솜사탕 티라미수 츄러스 와플 팝콘 타르트 꽈배기',
}
const topics = Object.keys(words)
const pick = (a) => a[crypto.getRandomValues(new Uint32Array(1))[0] % a.length]
const norm = (value) => value.normalize('NFC').replace(/\s/g, '').toLowerCase()
const durations = { waiting: 120, ready: 35, clue: 50, discuss: 90, vote: 45, guess: 35, done: 120 }
const stage = (x, phase, now) => {
  x.phase = phase
  x.until = now + durations[phase] * 1000
}
const assert = (test, code = 'bad') => {
  if (!test) throw new Error(code)
}
export const busy = (r) => !!r.liar && r.liar.phase !== 'done'

export function liarView(x, id) {
  const { game, host, mode, players, phase, until, turn, reveal, random } = x
  const mine = players.includes(id)
  const pub = { game, host, mode, players: [...players], phase, until, turn, reveal, random }
  if (!random || phase === 'done' || (mine && phase !== 'waiting' && (id !== x.spy || reveal))) pub.topic = x.topic
  if (mine) pub.hints = [...x.hints]
  if (mine && phase !== 'waiting' && phase !== 'done') {
    pub.role = x.spy === id ? 'liar' : 'citizen'
    if (id !== x.spy) pub.word = x.word
  }
  if (phase === 'ready' || phase === 'vote') {
    const actions = phase === 'ready' ? x.ready : x.votes
    pub.count = Object.keys(actions).length
    pub.sent = !!actions[id]
  }
  if (phase === 'done') Object.assign(pub, { spy: x.spy, word: x.word, result: x.result, totals: x.totals })
  return pub
}

function finish(x, result, now) {
  x.result = result
  stage(x, 'done', now)
}
function tally(x, now) {
  const ballots = Object.values(x.votes)
  x.totals = x.players.map((id) => ballots.filter((v) => v === id).length)
  const max = Math.max(...x.totals)
  if (x.totals.filter((n) => n === max).length !== 1) finish(x, 'tie', now)
  else if (x.players[x.totals.indexOf(max)] !== x.spy) finish(x, 'escape', now)
  else stage(x, 'guess', now)
}
function next(x, now) {
  if (++x.turn >= x.players.length) stage(x, 'discuss', now)
  else stage(x, 'clue', now)
}
function eligible(s, r) {
  return r.who
    .filter((w) => !w.out && s.members.some((m) => m.id === w.id && m.left == null && !m.hidden))
    .map((w) => w.id)
}
export function maintainLiar(s, now) {
  let changed = false
  for (const r of s.rooms) {
    const x = r.liar
    if (!x) continue
    const ids = eligible(s, r)
    if (
      r.end ||
      ids.length < 3 ||
      !ids.includes(x.host) ||
      (x.phase !== 'waiting' && x.phase !== 'done' && x.players.some((id) => !ids.includes(id)))
    ) {
      delete r.liar
      changed = true
      continue
    }
    if (x.phase === 'waiting' && x.players.some((id) => !ids.includes(id))) {
      x.players = x.players.filter((id) => ids.includes(id))
      changed = true
    }
    if (x.until > now) continue
    changed = true
    switch (x.phase) {
      case 'ready':
        stage(x, 'clue', now)
        break
      case 'clue':
        next(x, now)
        break
      case 'discuss':
        stage(x, 'vote', now)
        break
      case 'vote':
        tally(x, now)
        break
      case 'guess':
        finish(x, 'miss', now)
        break
      default:
        delete r.liar
    }
  }
  return changed
}

export function playLiar(s, me, p, now, post, limit) {
  const r = s.rooms.find((v) => v.id === p.r)
  assert(r && r.k === 'dm' && !r.end && r.open, 'ended')
  const ids = eligible(s, r)
  const id = me.id
  assert(ids.includes(id) && ids.length >= 3, 'ended')
  const x = r.liar
  const op = p.op
  if (op === 'create') {
    assert(
      !busy(r) &&
        !s.games.some(
          (v) =>
            v.scope === 'room' && v.r === r.id && (v.status === 'playing' || (v.status === 'waiting' && now < v.until)),
        ),
      'changed',
    )
    const random = p.topic === '랜덤'
    assert((random || topics.includes(p.topic)) && ['chat', 'talk'].includes(p.mode) && typeof p.reveal === 'boolean')
    limit(s, id, 'gameCreate', now)
    r.liar = {
      game: crypto.randomUUID(),
      host: id,
      players: [id],
      mode: p.mode,
      random,
      reveal: !random || p.reveal,
      topic: random ? pick(topics) : p.topic,
      turn: 0,
      hints: [],
      ready: {},
      votes: {},
    }
    stage(r.liar, 'waiting', now)
    r.at = now
    return null
  }
  assert(x && x.game === p.game && x.until > now && x.phase !== 'done', 'changed')
  const host = id === x.host
  if (op === 'cancel' && host && ['waiting', 'ready', 'clue', 'discuss'].includes(x.phase)) {
    delete r.liar
    return null
  }
  if (x.phase === 'waiting') {
    if (op === 'join' || op === 'leave') limit(s, id, 'gameJoin', now)
    if (op === 'join' && !x.players.includes(id)) x.players.push(id)
    else if (op === 'leave' && !host) x.players = x.players.filter((v) => v !== id)
    else if (op === 'start' && host && x.players.length >= 3 && x.players.every((v) => ids.includes(v))) {
      x.spy = pick(x.players)
      x.word = pick(words[x.topic].split(' '))
      const order = []
      while (x.players.length) order.push(x.players.splice(x.players.indexOf(pick(x.players)), 1)[0])
      x.players = order
      stage(x, 'ready', now)
    } else assert(false, 'changed')
    return null
  }
  assert(x.players.includes(id), 'auth')
  if (x.phase === 'ready' && op === 'ready') {
    x.ready[id] = true
    if (Object.keys(x.ready).length === x.players.length) stage(x, 'clue', now)
  } else if (x.phase === 'clue' && op === 'clue' && x.players[x.turn] === id) {
    if (x.mode === 'chat') {
      assert(typeof p.text === 'string' && p.text.trim() && p.text.length <= 80)
      const hint = post({ r: r.id, b: '힌트 ' + (x.turn + 1) + ' · ' + p.text.trim(), cid: crypto.randomUUID() })
      x.hints.push(hint.id)
    }
    next(x, now)
  } else if (x.phase === 'discuss' && op === 'voteStart' && host) {
    stage(x, 'vote', now)
  } else if (x.phase === 'vote' && op === 'vote') {
    assert(!x.votes[id] && p.target !== id && x.players.includes(p.target))
    x.votes[id] = p.target
    if (Object.keys(x.votes).length === x.players.length) tally(x, now)
  } else if (x.phase === 'guess' && op === 'guess' && x.spy === id) {
    assert(typeof p.text === 'string' && p.text.trim() && p.text.length <= 40)
    finish(x, norm(p.text) === norm(x.word) ? 'correct' : 'miss', now)
  } else assert(false, 'changed')
  return null
}
