/**
 * "Warn every 5 deletes" counter for the SID anti-link bot.
 *
 * Every time a member's link is deleted, their delete count for that
 * group goes up by one. The bot warns them on the 1st delete, then
 * again on the 6th, 11th, 16th, ... — one warning per 5 deletes —
 * and deletes silently in between, so the bot never looks like it is
 * spamming the group with warnings.
 *
 * Counts live in Redis (a Hash per group, key
 * `antilink:warned:<groupJid>`, field = sender JID), so they survive
 * redeploys. Without Redis (local dev only) it falls back to an
 * in-memory Map.
 */
import { jidNormalizedUser } from 'baileys'

export const WARN_EVERY = 5

const warnedKey = (groupJid) => `antilink:warned:${groupJid}`

/**
 * @param {object|null} redis - node-redis client, or null for in-memory
 * @returns {{ recordDelete: (groupJid: string, senderJid: string) => Promise<{ count: number, shouldWarn: boolean, warningNumber: number }> }}
 *   recordDelete counts one more deleted link for this sender in this
 *   group and says whether the bot should warn this time. `warningNumber`
 *   is 1 for their first warning, 2 for the next, and so on (0 when no
 *   warning is due), so each warning can use a different message.
 */
export function createWarnedStore(redis) {
	const memory = new Map()

	const recordDelete = async (groupJid, senderJid) => {
		const sender = jidNormalizedUser(senderJid)
		let count
		if (redis) {
			// HINCRBY is atomic: count the delete, get the new total.
			count = await redis.hIncrBy(warnedKey(groupJid), sender, 1)
		} else {
			const key = `${groupJid}|${sender}`
			count = (memory.get(key) || 0) + 1
			memory.set(key, count)
		}
		// Warn on the 1st delete, then every 5th after that: 1, 6, 11, ...
		const shouldWarn = (count - 1) % WARN_EVERY === 0
		const warningNumber = shouldWarn ? Math.floor((count - 1) / WARN_EVERY) + 1 : 0
		return { count, shouldWarn, warningNumber }
	}

	return { recordDelete }
}
