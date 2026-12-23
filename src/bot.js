/**
 * SID anti-link WhatsApp bot (Baileys 7, Node 20+).
 *
 * Flow for every new message in a watched group:
 *   1. Ignore DMs, unwatched groups, and the bot's own messages.
 *   2. Pull the text out of the message (plain text, captions, ...).
 *   3. If a non-admin, non-owner member posted a non-whitelisted link:
 *      a. delete the message for everyone (needs the bot to be group admin)
 *      b. send a warning in the group mentioning/tagging the sender
 *
 * Linking: on first start with no session, a QR code is printed to the
 * logs (scan it with the SPARE number: WhatsApp → Linked devices →
 * Link a device). If PAIRING_NUMBER is set, an 8-digit pairing code is
 * printed instead — enter it on the phone at Linked devices → Link with
 * phone number. The session is saved to Redis, so redeploys keep it.
 */
import makeWASocket, {
	DisconnectReason,
	fetchLatestBaileysVersion,
	Browsers,
	useMultiFileAuthState,
	jidNormalizedUser,
} from 'baileys'
import { createClient } from 'redis'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { rm } from 'node:fs/promises'
import { useRedisAuthState } from './auth-redis.js'
import { shouldDeleteMessage, buildWarningMessage } from './decide.js'
import { extractMessageText } from './message.js'
import { createWarnedStore } from './warned.js'

const RECONNECT_DELAY_MS = 5000
const METADATA_CACHE_TTL_MS = 5 * 60 * 1000

export async function startBot(config) {
	const log = pino({ level: config.logLevel })

	// ---- auth backend: Redis when available, local folder for dev only ----
	let redis = null
	let auth
	let clearAuth
	if (config.redisUrl) {
		redis = createClient({ url: config.redisUrl })
		redis.on('error', (err) => log.error({ err }, 'redis error'))
		await redis.connect()
		auth = await useRedisAuthState(redis, 'antilink:auth')
		clearAuth = auth.clearAll
		log.info('auth backend: redis (session survives redeploys)')
	} else {
		log.warn('REDIS_URL is not set — using local auth folder (DEV ONLY: the session is lost on redeploy)')
		auth = await useMultiFileAuthState(config.authDir)
		clearAuth = async () => {
			await rm(config.authDir, { recursive: true, force: true })
		}
		log.info('auth backend: local folder')
	}

	// ---- warned store: counts deletes per sender per group, so the bot
	// warns on the 1st delete and then every 5th (6th, 11th, ...) and
	// deletes silently in between. Redis when available, in-memory for dev.
	const warnedStore = createWarnedStore(redis)

	if (config.allowedGroupJids.length === 0) {
		log.warn('ALLOWED_GROUP_JIDS is empty — the bot will watch no groups until it is set')
	} else {
		log.info({ groups: config.allowedGroupJids }, 'watching groups')
	}

	let version
	try {
		;({ version } = await fetchLatestBaileysVersion())
	} catch (err) {
		log.warn({ err }, 'could not fetch latest WA version, using Baileys default')
	}

	let sock = null
	let closing = false
	let pairingRequested = false
	const metadataCache = new Map() // groupJid -> { meta, at }

	const getGroupMetadata = async (jid) => {
		const cached = metadataCache.get(jid)
		if (cached && Date.now() - cached.at < METADATA_CACHE_TTL_MS) return cached.meta
		const meta = await sock.groupMetadata(jid)
		metadataCache.set(jid, { meta, at: Date.now() })
		return meta
	}

	const isSenderAdmin = (meta, senderJid) => {
		const sender = jidNormalizedUser(senderJid)
		return meta.participants.some((p) => {
			const isMatch =
				jidNormalizedUser(p.id) === sender ||
				(p.lid && jidNormalizedUser(p.lid) === sender)
			return isMatch && (p.admin === 'admin' || p.admin === 'superadmin')
		})
	}

	const handleMessage = async (msg) => {
		const remoteJid = msg.key?.remoteJid
		if (!remoteJid || !remoteJid.endsWith('@g.us')) return // groups only
		if (!config.allowedGroupJids.includes(remoteJid)) {
			// Log it so the group JID can be copied into ALLOWED_GROUP_JIDS.
			log.info(
				{ group: remoteJid, sender: msg.key.participant || remoteJid },
				'message in unwatched group — add this JID to ALLOWED_GROUP_JIDS to watch it',
			)
			return
		}
		if (msg.key.fromMe) return // never moderate the bot's own messages
		const senderJid = msg.key.participant || remoteJid
		const text = extractMessageText(msg)
		if (!text) return

		const senderIsOwner = config.ownerJids.some(
			(owner) => jidNormalizedUser(owner) === jidNormalizedUser(senderJid),
		)
		let senderIsAdmin = false
		try {
			const meta = await getGroupMetadata(remoteJid)
			senderIsAdmin = isSenderAdmin(meta, senderJid)
		} catch (err) {
			log.warn({ err, group: remoteJid }, 'could not fetch group metadata; treating sender as non-admin')
		}

		if (!shouldDeleteMessage({ text, senderIsAdmin, senderIsOwner, whitelist: config.whitelist })) return

		// 1. Delete the link message for everyone (bot must be group admin).
		try {
			await sock.sendMessage(remoteJid, { delete: msg.key })
		} catch (err) {
			log.error(
				{ err, group: remoteJid, msgId: msg.key.id },
				'failed to delete link message — is the bot an admin in this group?',
			)
			return
		}

		// 2. Warn the sender — but only on the 1st delete and then every
		// 5th after that (6th, 11th, ...). In between, delete silently
		// so the bot doesn't look like it's spamming warnings.
		const { count, shouldWarn, warningNumber } = await warnedStore.recordDelete(remoteJid, senderJid)
		if (shouldWarn) {
			const warning = buildWarningMessage(senderJid, warningNumber)
			try {
				await sock.sendMessage(remoteJid, { text: warning.text, mentions: warning.mentions })
			} catch (err) {
				log.error({ err, group: remoteJid }, 'link message deleted, but the warning failed to send')
				return
			}
			log.info({ group: remoteJid, sender: senderJid, deletes: count }, 'deleted link message and warned sender')
		} else {
			log.info({ group: remoteJid, sender: senderJid, deletes: count }, 'deleted link message silently (no warning due this time)')
		}
	}

	const connect = async () => {
		sock = makeWASocket({
			version,
			auth: auth.state,
			logger: pino({ level: config.logLevel }),
			browser: Browsers.ubuntu('SID Antilink'),
			// Don't auto-connect on creation: we call connect() ourselves and
			// keep the same socket usable across disconnects (Baileys 7).
			autoConnect: false,
			emitOwnEvents: false,
		})
		sock.ev.on('creds.update', auth.saveCreds)

		sock.ev.on('connection.update', async (update) => {
			const { connection, lastDisconnect, qr } = update

			if (qr) {
				if (config.pairingNumber && !sock.authState.creds.registered && !pairingRequested) {
					pairingRequested = true
					try {
						const code = await sock.requestPairingCode(config.pairingNumber)
						log.info(
							`Pairing code for ${config.pairingNumber}: ${code} — on the phone: WhatsApp → Linked devices → Link with phone number`,
						)
					} catch (err) {
						log.error({ err }, 'pairing-code request failed; scan the QR code instead')
						qrcode.generate(qr, { small: true })
					}
				} else {
					qrcode.generate(qr, { small: true })
					log.info('Scan the QR above with the SPARE number: WhatsApp → Linked devices → Link a device')
				}
			}

			if (connection === 'open') {
				pairingRequested = false
				log.info({ me: sock.user?.id }, 'WhatsApp connected')
			}

			if (connection === 'close') {
				const statusCode = lastDisconnect?.error?.output?.statusCode
				const reason = lastDisconnect?.error?.message
				log.warn({ statusCode, reason }, 'WhatsApp connection closed')
				if (closing) return
				if (statusCode === DisconnectReason.loggedOut) {
					// The number was unlinked from the phone: the saved
					// session is dead. Wipe it so the next connect prints
					// a fresh QR / pairing code.
					log.error('Logged out (device removed). Clearing saved session — a fresh link will be needed.')
					try {
						await clearAuth()
					} catch (err) {
						log.error({ err }, 'failed to clear auth state')
					}
					// Fresh auth state, fresh socket, fresh QR.
					const fresh = config.redisUrl
						? await useRedisAuthState(redis, 'antilink:auth')
						: await useMultiFileAuthState(config.authDir)
					auth = fresh
					setTimeout(() => connect().catch((err) => log.error({ err }, 'reconnect failed')), RECONNECT_DELAY_MS)
				} else {
					setTimeout(() => {
						sock
							.connect()
							.catch((err) => {
								log.error({ err }, 'reconnect failed; rebuilding socket')
								connect().catch((e) => log.error({ err: e }, 'rebuild failed'))
							})
					}, RECONNECT_DELAY_MS)
				}
			}
		})

		sock.ev.on('messages.upsert', async ({ messages, type }) => {
			if (type !== 'notify') return // only live incoming messages
			for (const msg of messages) {
				try {
					await handleMessage(msg)
				} catch (err) {
					log.error({ err, id: msg.key?.id }, 'message handler failed')
				}
			}
		})

		await sock.connect()
	}

	await connect()

	const close = async () => {
		closing = true
		try {
			await sock?.end(undefined)
		} catch {
			/* already closed */
		}
		try {
			await redis?.quit()
		} catch {
			/* already closed */
		}
	}

	return { sock, close }
}
