import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createWarnedStore, WARN_EVERY } from '../src/warned.js'

/** Minimal in-memory stand-in for a node-redis v6 client (HINCRBY only). */
function fakeRedis() {
	const hashes = new Map()
	return {
		hIncrBy: async (hash, field, increment) => {
			if (!hashes.has(hash)) hashes.set(hash, new Map())
			const h = hashes.get(hash)
			const next = (Number(h.get(field)) || 0) + increment
			h.set(field, next)
			return next
		},
	}
}

const GROUP = '120363419107816932@g.us'
const OTHER_GROUP = '120363000000000000@g.us'
const SENDER = '121312206946543@lid'
const OTHER_SENDER = '999999999999999@lid'

describe('createWarnedStore (Redis backend)', () => {
	it('warns on the 1st delete, then every 5th after that', async () => {
		const store = createWarnedStore(fakeRedis())
		assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: 1, shouldWarn: true, warningNumber: 1 })
		for (let n = 2; n <= 5; n++) {
			assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: n, shouldWarn: false, warningNumber: 0 })
		}
		assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: 6, shouldWarn: true, warningNumber: 2 })
		for (let n = 7; n <= 10; n++) {
			assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: n, shouldWarn: false, warningNumber: 0 })
		}
		assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: 11, shouldWarn: true, warningNumber: 3 })
	})

	it('counts each sender separately in the same group', async () => {
		const store = createWarnedStore(fakeRedis())
		await store.recordDelete(GROUP, SENDER)
		assert.deepEqual(await store.recordDelete(GROUP, OTHER_SENDER), {
			count: 1,
			shouldWarn: true,
			warningNumber: 1,
		})
	})

	it('counts the same sender separately in different groups', async () => {
		const store = createWarnedStore(fakeRedis())
		await store.recordDelete(GROUP, SENDER)
		assert.deepEqual(await store.recordDelete(OTHER_GROUP, SENDER), {
			count: 1,
			shouldWarn: true,
			warningNumber: 1,
		})
	})

	it('uses WARN_EVERY = 5 as the warning gap', () => {
		assert.equal(WARN_EVERY, 5)
	})
})

describe('createWarnedStore (in-memory fallback, no Redis)', () => {
	it('warns on the 1st and 6th delete, silent in between', async () => {
		const store = createWarnedStore(null)
		assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: 1, shouldWarn: true, warningNumber: 1 })
		for (let n = 2; n <= 5; n++) {
			const got = await store.recordDelete(GROUP, SENDER)
			assert.equal(got.shouldWarn, false)
			assert.equal(got.count, n)
		}
		assert.deepEqual(await store.recordDelete(GROUP, SENDER), { count: 6, shouldWarn: true, warningNumber: 2 })
	})
})
