/**
 * Baileys auth state backed by Redis.
 *
 * Mirrors the shape of Baileys' own `useMultiFileAuthState` (same
 * `{ state, saveCreds }` return, same `BufferJSON` serialisation, same
 * `app-state-sync-key` protobuf handling) but stores everything in Redis
 * instead of files, so a Render redeploy (ephemeral disk) never loses
 * the linked session.
 *
 * Layout under `prefix` (default "antilink:auth"):
 *   - `<prefix>:creds`  — JSON string of the auth creds
 *   - `<prefix>:keys`   — Redis hash, one field per signal record:
 *                         field "<type>:<id>" → JSON string of the record
 *
 * `clear()` removes only the key records (like the file version, which
 * keeps creds.json). `clearAll()` removes creds too — used when WhatsApp
 * logs the device out and a fresh link is needed.
 *
 * The `redis` client passed in must already be connected (node-redis v6:
 * createClient({ url }) + connect()). Only `get`, `set`, `hmGet`,
 * `hSet`, `hDel`, `hGetAll`, `del` are used.
 */
import { initAuthCreds, BufferJSON, proto } from 'baileys'

export async function useRedisAuthState(redis, prefix = 'antilink:auth') {
	const credsKey = `${prefix}:creds`
	const keysHash = `${prefix}:keys`
	const fieldFor = (type, id) => `${type}:${id}`

	const parseOrThrow = (raw, what) => {
		try {
			return JSON.parse(raw, BufferJSON.reviver)
		} catch (err) {
			throw new Error(`Auth data in Redis is corrupt (${what}): ${err.message}`)
		}
	}

	const storedCreds = await redis.get(credsKey)
	const creds = storedCreds ? parseOrThrow(storedCreds, 'creds') : initAuthCreds()

	const fromStored = (type, value) => {
		if (type === 'app-state-sync-key' && value) {
			return proto.Message.AppStateSyncKeyData.fromObject(value)
		}
		return value
	}

	const keys = {
		get: async (type, ids) => {
			const fields = ids.map((id) => fieldFor(type, id))
			const values = await redis.hmGet(keysHash, fields)
			const data = {}
			values.forEach((raw, i) => {
				if (raw === null || raw === undefined) return
				data[ids[i]] = fromStored(type, parseOrThrow(raw, `${type}:${ids[i]}`))
			})
			return data
		},

		set: async (data) => {
			for (const type of Object.keys(data)) {
				for (const id of Object.keys(data[type])) {
					const value = data[type][id]
					const field = fieldFor(type, id)
					if (value) {
						await redis.hSet(keysHash, field, JSON.stringify(value, BufferJSON.replacer))
					} else {
						await redis.hDel(keysHash, field)
					}
				}
			}
		},

		clear: async () => {
			await redis.del(keysHash)
		},

		list: async function* (type) {
			const all = await redis.hGetAll(keysHash)
			const typePrefix = `${type}:`
			for (const [field, raw] of Object.entries(all)) {
				if (!field.startsWith(typePrefix)) continue
				const id = field.slice(typePrefix.length)
				yield [id, fromStored(type, parseOrThrow(raw, field))]
			}
		},

		listIds: async function* (type) {
			const all = await redis.hGetAll(keysHash)
			const typePrefix = `${type}:`
			for (const field of Object.keys(all)) {
				if (field.startsWith(typePrefix)) yield field.slice(typePrefix.length)
			}
		},
	}

	const saveCreds = async () => {
		await redis.set(credsKey, JSON.stringify(creds, BufferJSON.replacer))
	}

	/** Remove creds AND keys — the session is gone, a fresh link is needed. */
	const clearAll = async () => {
		await redis.del(credsKey)
		await redis.del(keysHash)
	}

	return { state: { creds, keys }, saveCreds, clearAll }
}
