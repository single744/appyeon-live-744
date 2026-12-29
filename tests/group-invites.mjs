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
