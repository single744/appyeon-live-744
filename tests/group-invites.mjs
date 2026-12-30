import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, run, sync, tick } from '../worker/store.mjs'

function setup() {
  let now = Date.now()
  // Keep tests away from the business-day cutoff.
  now = Math.floor(now / 86400000) * 86400000 + 3600000
  let s = initial(now)
  const codes = s.tables.map((t) => t.code)
  const users = codes.slice(0, 9).map((code, i) =>
    run(
      s,
      {
        k: 'guest',
        m: 'join',
        p: {
          code,
          device: crypto.randomUUID(),
          nick: '손님' + (i + 1),
          g: 'm',
          face: 0,
          mode: 'new',
        },
      },
      now,
    ),
  )
  const id = (i) => users[i - 1].me.id
  const call = (i, m, p) => run(s, { k: 'guest', t: users[i - 1].token, m, p }, now)
  const snap = (i) => sync(s, 'guest', users[i - 1].token, now).snap
  const send = (i, m, p) => call(i, m, { ...p, cid: crypto.randomUUID() })
  const { room, m } = send(1, 'dm', { to: id(2), b: '둘만의 대화' })
  const r = room.id
  const invite = (i) => call(1, 'invite', { r, who: id(i) })
  const accept = (i) => call(i, 'respondInvite', { id: snap(i).offers[0].id, accept: true })
  assert.throws(() => invite(3), /wait/)
  send(2, 'say', { r, b: '답장' })
  return {
    id,
    call,
    snap,
    send,
    invite,
    accept,
    r,
    first: m.id,
    admin() {
      const t = crypto.randomUUID()
      s.admins.push({ token: t, name: '카운터', until: now + 60000 })
      return {
        request: (m,p) => run(s, { k:'admin', t, m, p }, now),
        snap: () => sync(s, 'admin', t, now).snap,
        play: (p) => run(s, { k: 'admin', t, m: 'gameLiar', p }, now),
      }
    },
    advance(ms) {
      now += ms
      s = JSON.parse(JSON.stringify(s))
      tick(s, now)
      assert.deepEqual(
        s.tables.map((t) => t.code),
        codes,
      )
    },
  }
}

test('Private history, opt-in and eight seats', () => {
  const { id, call, snap, send, invite, accept, r, first, advance } = setup()
  invite(3)
  assert.throws(() => call(3, 'load', { r }))
  const offer = snap(3).offers[0]
  assert.throws(() => call(4, 'respondInvite', { id: offer.id, accept: true }))
  advance(120001)
  assert.equal(snap(3).offers.length, 0)
  assert.throws(() => call(3, 'respondInvite', { id: offer.id, accept: true }))
  call(3, 'block', { who: id(2), on: true })
  assert.throws(() => invite(3), /nodm/)
  call(3, 'block', { who: id(2), on: false })
  for (let i = 3; i <= 8; i++) {
    invite(i)
    accept(i)
  }
  assert.throws(() => invite(9), /full/)
  assert.equal(snap(8).rooms[0].who.length, 8)
  send(1, 'say', { r, b: '다 같이', re: first })
  const list = call(8, 'load', { r }).list
  assert.ok(!JSON.stringify(list).includes('둘만의 대화'))
  assert.equal(list.at(-1).re, undefined)
  assert.notEqual(send(1, 'dm', { to: id(2), b: '개인 대화' }).room.id, r)
})
for (const kind of ['draw', 'tap', 'quick', 'five', 'minority', 'rps'])
  test('Three tables: ' + kind, () => {
    const { call, snap, invite, accept, r, advance } = setup()
    invite(3)
    accept(3)
    const { id } = call(1, 'gameCreate', { kind, r })
    for (const i of [2, 3]) call(i, 'gameJoin', { id })
    assert.throws(() => call(4, 'gameJoin', { id }))
    let game = call(1, 'gameStart', { id })
    for (let round = 1; round <= 5 && game.status === 'playing'; round++) {
      if (kind !== 'draw') {
        advance(game.start - snap(1).now + 50)
        for (const i of [1, 2, 3])
          if (game.players[i - 1]?.active)
            call(i, 'gamePlay', {
              id,
              round,
              choice:
                kind === 'rps'
                  ? ['rock', 'paper', 'scissors'][i - 1]
                  : kind === 'minority'
                    ? i === 1
                      ? 'A'
                      : 'B'
                    : 'tap',
              seq: i,
            })
      }
      advance(game.until - snap(1).now + 10)
      game = snap(1).games[0]
    }
    assert.equal(game.status, 'done')
    assert.equal(game.winners.length, 1)
    assert.deepEqual(snap(2).games, snap(3).games)
    assert.deepEqual(snap(4).games, [])
  })

for (const [mode, topic, reveal] of [
  ['chat', '랜덤', false],
  ['chat', '음식', true],
  ['talk', '랜덤', true],
  ['talk', '동물', true],
]) {
  test('라이어 게임 ' + [mode, topic, reveal].join(' '), () => {
    const { id, call, snap, send, invite, accept, r, advance, admin } = setup()
    const staff = admin()
    const opts = { r, op: 'create', mode, topic, reveal }
    assert.throws(() => call(1, 'gameLiar', opts))
    assert.throws(() => call(1, 'gameLiar', { ...opts, r: 'lobby' }))
    const service = staff.request('talk', { who:id(1) }).id
    assert.throws(() => call(1, 'gameLiar', { ...opts, r: service }))
    invite(3)
    accept(3)
    assert.throws(() => staff.play(opts))
    assert.throws(() => call(4, 'gameLiar', opts))
    call(1, 'gameLiar', opts)
    const view = (i) => snap(i).rooms.find((q) => q.id === r)?.liar
    const game = view(1).game
    const act = (i, op, p = {}) => call(i, 'gameLiar', { r, game, op, ...p })
    assert.throws(() => call(1, 'gameCreate', { kind: 'draw', r }))
    assert.equal(view(1).topic, topic === '랜덤' ? undefined : topic)
    act(2, 'join')
    assert.throws(() => act(1, 'start'))
    act(3, 'join')
    assert.throws(() => act(2, 'start'))
    act(1, 'start')
    invite(4)
    accept(4)
    assert.equal(view(4).role, undefined)
    assert.equal(view(4).word, undefined)
    assert.throws(() => act(4, 'join'))
    const players = [1, 2, 3]
    const spy = players.find((i) => view(i).role === 'liar')
    const citizens = players.filter((i) => i !== spy)
    const word = view(citizens[0]).word
    assert.ok(word)
    assert.equal(view(citizens[1]).word, word)
    assert.ok(!JSON.stringify(snap(spy)).includes(word))
    assert.equal(view(spy).topic, reveal ? view(citizens[0]).topic : undefined)
    assert.ok(!JSON.stringify(staff.snap()).includes(game))
    assert.ok(!JSON.stringify(staff.snap()).includes(word))
    for (const i of players) act(i, 'ready')
    advance(1000)
    const before = call(1, 'load', { r }).list.length
    for (const uid of view(1).players) {
      const n = players.find((i) => id(i) === uid)
      assert.throws(() => act((n % 3) + 1, 'clue', { text: '순서 아님' }))
      assert.equal(view(n).phase, 'clue')
      act(n, 'clue', mode === 'chat' ? { text: '힌트입니다' } : {})
    }
    assert.equal(call(1, 'load', { r }).list.length - before, mode === 'chat' ? 3 : 0)
    assert.equal(view(1).phase, 'discuss')
    act(1, 'voteStart')
    assert.throws(() => act(1, 'vote', { target: id(1) }))
    act(citizens[0], 'vote', { target: id(spy) })
    assert.throws(() => act(citizens[0], 'vote', { target: id(spy) }))
    assert.equal(view(spy).votes, undefined)
    act(citizens[1], 'vote', { target: id(spy) })
    act(spy, 'vote', { target: id(citizens[0]) })
    assert.equal(view(spy).phase, 'guess')
    assert.throws(() => act(citizens[0], 'guess', { text: word }))
    act(spy, 'guess', { text: mode === 'talk' ? word : '틀린답' })
    assert.equal(view(1).phase, 'done')
    assert.equal(view(2).result, mode === 'talk' ? 'correct' : 'miss')
    assert.equal(view(3).spy, id(spy))
    assert.equal(view(spy).word, word)
    call(2, 'gameLiar', opts)
    assert.throws(() => act(1, 'cancel'))
    advance(121000)
    assert.equal(view(1), undefined)
  })
}

test('라이어 게임 시간 만료, 동점 및 퇴장 처리', () => {
  const { call, snap, invite, accept, r, advance } = setup()
  for (const i of [3, 4]) {
    invite(i)
    accept(i)
  }
  const view = () => snap(1).rooms[0].liar
  const play = (i, op) => call(i, 'gameLiar', { r, op, mode: 'talk', topic: '장소', reveal: true, game: view()?.game })
  play(1, 'create')
  play(2, 'join')
  play(3, 'join')
  play(1, 'start')
  for (const phase of ['ready', 'clue', 'clue', 'clue', 'discuss', 'vote']) {
    assert.equal(view().phase, phase)
    advance(view().until - snap(1).now + 10)
  }
  assert.equal(view().result, 'tie')
  play(1, 'create')
  play(2, 'join')
  play(3, 'join')
  play(1, 'start')
  call(3, 'quit', { r })
  assert.equal(view(), undefined)
  call(1, 'gameCreate', { kind: 'draw', r })
  assert.throws(() => play(1, 'create'))
})

test('8인 대화방의 익명 투표와 라이어 도주', () => {
  const { id, call, snap, r, invite, accept } = setup()
  for (let i = 3; i <= 8; i++) {
    invite(i)
    accept(i)
  }
  const view = (i) => snap(i).rooms.find((room) => room.id === r).liar
  const play = (i, op, target) =>
    call(i, 'gameLiar', { r, game: view(i)?.game, op, target, mode: 'talk', topic: '스포츠', reveal: true })
  play(1, 'create')
  const all = [1, 2, 3, 4, 5, 6, 7, 8]
  for (const i of all.slice(1)) play(i, 'join')
  play(1, 'start')
  assert.equal(all.filter((i) => view(i).role === 'liar').length, 1)
  const citizen = all.find((i) => view(i).role === 'citizen')
  for (const i of all) play(i, 'ready')
  for (const uid of view(1).players)
    play(
      all.find((i) => id(i) === uid),
      'clue',
    )
  play(1, 'voteStart')
  for (const i of all) {
    assert.equal(view(i).totals, undefined)
    play(i, 'vote', id(i === citizen ? (i % 8) + 1 : citizen))
  }
  assert.equal(view(8).result, 'escape')
  assert.equal(Math.max(...view(1).totals), 7)
  assert.equal(view(1).votes, undefined)
})

test('직원 호출 차단, 매장 안내 읽기 전용 및 신고 유지', () => {
  const { id, call, snap, send, admin } = setup()
  const { request, snap: desk } = admin()
  assert.throws(() => send(1, 'call', { b: '기존 화면 요청' }))
  assert.equal(desk().rooms.length, 0)
  assert.throws(() => send(1, 'say', { r: 'lobby', k: 'call', b: '요청' }))
  const r = request('talk', { who: id(1) }).id
  assert.equal(snap(1).rooms.some(room => room.id === r), false)
  request('reply', { r, cid: crypto.randomUUID(), b: '안내입니다' })
  assert.equal(snap(1).rooms.find(room => room.id === r).last.b, '안내입니다')
  assert.equal(snap(2).rooms.some(room => room.id === r), false)
  assert.throws(() => send(1, 'say', { r, b: '답장' }), /ended/)
  assert.throws(() => send(1, 'say', { r, k:'cheers', b:'' }), /ended/)
  assert.equal(desk().rooms[0].todo, false)
  call(1, 'report', { who:id(2), why:'기타', text:'확인 부탁드립니다' })
  assert.equal(desk().reports.length, 1)
  request('say', { b: '전체 공지', cid: crypto.randomUUID() })
  assert.equal(snap(2).lobby.at(-1).b, '전체 공지')
})

test('같은 테이블의 모르는 사용자는 신고로 접수하고 QR 유지', () => {
  const now = Date.now()
  const s = initial(now)
  const qr = s.tables.map(t => t.code)
  const sit = (nick,mode) => run(s, { k:'guest', m:'join', p:{ code:qr[0], device:crypto.randomUUID(), nick, g:'f', face:0, mode } }, now)
  const first = sit('매화', 'new')
  const mate = sit('달빛', 'with')
  assert.equal(run(s, {k:'guest',t:first.token,m:'drop',p:{who:mate.me.id}}, now).out, false)
  assert.equal(s.reports[0].target.id, mate.me.id)
  assert.equal(s.rooms.length, 0)
  assert.deepEqual(s.tables.map(t=>t.code), qr)
})
