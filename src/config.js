/**
 * Environment configuration for the SID anti-link bot.
 * Every value comes from the environment (Render dashboard) — nothing
 * secret is ever baked into the code.
 */

// Sadiq's own links — always allowed, even though they are links.
export const DEFAULT_WHITELIST = [
	't.me/SiDUpdatE',
	't.me/SiDUpdatE_TG',
	'chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH',
]

function splitList(value) {
	return String(value || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean)
}

/** Normalise a group JID: bare digits become "<digits>@g.us". */
export function normalizeGroupJid(jid) {
	const j = String(jid || '').trim()
	if (!j) return ''
	if (j.includes('@')) return j
	if (/^\d+$/.test(j)) return `${j}@g.us`
	return j
}

export function loadConfig(env = process.env) {
	return {
		/** Port Render gives the web service (health endpoint listens here). */
		port: Number(env.PORT) || 3000,
		/** WhatsApp group JIDs the bot watches, e.g. "123456789@g.us,987654321@g.us". */
		allowedGroupJids: splitList(env.ALLOWED_GROUP_JIDS).map(normalizeGroupJid),
		/** Link targets that are never deleted. Defaults to Sadiq's own links. */
		whitelist: env.WHITELIST ? splitList(env.WHITELIST) : [...DEFAULT_WHITELIST],
		/** JIDs that are exempt even if they are not group admins (Sadiq). */
		ownerJids: splitList(env.OWNER_JIDS),
		/** Digits-only phone number for pairing-code linking (optional). */
		pairingNumber: (env.PAIRING_NUMBER || '').replace(/\D/g, '') || null,
		/** Redis URL of the shared leon-memory store. Unset = local auth folder (dev only). */
		redisUrl: env.REDIS_URL || null,
		/** Local auth folder used only when REDIS_URL is unset. */
		authDir: env.AUTH_DIR || './auth',
		/** Set DISABLE_WHATSAPP=1 to run the health server only (smoke tests). */
		disableWhatsApp: env.DISABLE_WHATSAPP === '1',
		logLevel: env.LOG_LEVEL || 'info',
	}
}
