import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { BufferJSON } from 'baileys'
import { useRedisAuthState } from '../src/auth-redis.js'

/** Minimal in-memory stand-in for a node-redis v6 client. */
function fakeRedis() {
	const strings = new Map()
	const hashes = new Map()
	return {
		get: async (key) => (strings.has(key) ? strings.get(key) : null),
		set: async (key, value) => {
			strings.set(key, value)
			return 'OK'
		},
		hmGet: async (hash, fields) => {
			const h = hashes.get(hash) || new Map()
			return fields.map((f) => (h.has(f) ? h.get(f) : null))
		},
		hSet: async (hash, field, value) => {
			if (!hashes.has(hash)) hashes.set(hash, new Map())
			hashes.get(hash).set(field, value)
			return 1
		},
		hDel: async (hash, field) => {
			const h = hashes.get(hash)
			if (!h) return 0
			return h.delete(field) ? 1 : 0
		},
		hGetAll: async (hash) => {
			const h = hashes.get(hash)
			return h ? Object.fromEntries(h) : {}
		},
		del: async (...keys) => {
			let n = 0
			for (const k of keys) {
				if (strings.delete(k)) n++
				if (hashes.delete(k)) n++
			}
			return n
		},
	}
}

const toJson = (v) => JSON.stringify(v, BufferJSON.replacer)

describe('useRedisAuthState', () => {
	it('creates fresh creds, saves them, and reloads the same creds', async () => {
		const redis = fakeRedis()
		const first = await useRedisAuthState(redis, 'test:auth')
		assert.equal(first.state.creds.registered, false)
		await first.saveCreds()

		const second = await useRedisAuthState(redis, 'test:auth')
		assert.equal(toJson(second.state.creds), toJson(first.state.creds))
	})

	it('round-trips signal keys (session bytes and key pairs)', async () => {
		const redis = fakeRedis()
		const { state } = await useRedisAuthState(redis, 'test:auth')
		const session = new Uint8Array([1, 2, 3, 4, 5])
		const preKey = { public: new Uint8Array([9, 9]), private: new Uint8Array([8, 8]) }
		await state.keys.set({
			session: { '23480@s.whatsapp.net.1': session },
			'pre-key': { 1: preKey },
		})
		const got = await state.keys.get('session', ['23480@s.whatsapp.net.1'])
		assert.deepEqual(got['23480@s.whatsapp.net.1'], Buffer.from(session))
		const gotKey = await state.keys.get('pre-key', [1])
		assert.deepEqual(gotKey[1].public, Buffer.from([9, 9]))
		assert.deepEqual(gotKey[1].private, Buffer.from([8, 8]))
	})

	it('returns {} for missing keys and deletes on null', async () => {
		const redis = fakeRedis()
		const { state } = await useRedisAuthState(redis, 'test:auth')
		assert.deepEqual(await state.keys.get('session', ['nope']), {})
		await state.keys.set({ session: { a: new Uint8Array([1]) } })
		assert.deepEqual(Object.keys(await state.keys.get('session', ['a'])), ['a'])
		await state.keys.set({ session: { a: null } })
		assert.deepEqual(await state.keys.get('session', ['a']), {})
	})

	it('clear() removes keys but keeps creds; clearAll() removes both', async () => {
		const redis = fakeRedis()
		const first = await useRedisAuthState(redis, 'test:auth')
		await first.saveCreds()
		await first.state.keys.set({ session: { a: new Uint8Array([1]) } })

		await first.state.keys.clear()
		assert.deepEqual(await first.state.keys.get('session', ['a']), {})
		const reloaded = await useRedisAuthState(redis, 'test:auth')
		assert.equal(toJson(reloaded.state.creds), toJson(first.state.creds))

		await first.clearAll()
		const fresh = await useRedisAuthState(redis, 'test:auth')
		assert.notEqual(toJson(fresh.state.creds), toJson(first.state.creds))
	})

	it('list() and listIds() enumerate one type only', async () => {
		const redis = fakeRedis()
		const { state } = await useRedisAuthState(redis, 'test:auth')
		await state.keys.set({
			session: { a: new Uint8Array([1]), b: new Uint8Array([2]) },
			'pre-key': { 1: { public: new Uint8Array([3]), private: new Uint8Array([4]) } },
		})
		const ids = []
		for await (const id of state.keys.listIds('session')) ids.push(id)
		assert.deepEqual(ids.sort(), ['a', 'b'])
		const listed = []
		for await (const [id] of state.keys.list('session')) listed.push(id)
		assert.deepEqual(listed.sort(), ['a', 'b'])
	})

	it('round-trips app-state-sync-key records through the protobuf codec', async () => {
		const redis = fakeRedis()
		const { state } = await useRedisAuthState(redis, 'test:auth')
		await state.keys.set({
			'app-state-sync-key': {
				abcd: { keyData: new Uint8Array([10, 20, 30]), fingerprint: { currentIndex: 1 }, timestamp: 123 },
			},
		})
		const got = await state.keys.get('app-state-sync-key', ['abcd'])
		assert.deepEqual(Buffer.from(got.abcd.keyData), Buffer.from([10, 20, 30]))
	})

	it('keeps different prefixes apart', async () => {
		const redis = fakeRedis()
		const a = await useRedisAuthState(redis, 'bot-a:auth')
		const b = await useRedisAuthState(redis, 'bot-b:auth')
		await a.saveCreds()
		await b.saveCreds()
		assert.notEqual(toJson(a.state.creds), toJson(b.state.creds))
	})
})
