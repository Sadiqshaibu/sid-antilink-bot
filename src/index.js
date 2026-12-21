/**
 * Entry point: start the health server first (so Render's health checks
 * pass even while WhatsApp is still connecting), then start the bot.
 * Set DISABLE_WHATSAPP=1 to run the health server only (smoke tests).
 */
import { loadConfig } from './config.js'
import { startHealthServer } from './health.js'
import { startBot } from './bot.js'

const config = loadConfig()

const server = startHealthServer(config.port)

let bot = null
if (config.disableWhatsApp) {
	console.log('[main] DISABLE_WHATSAPP=1 — WhatsApp connection skipped (health check only)')
} else {
	bot = await startBot(config)
	console.log('[main] SID anti-link bot started')
}

const shutdown = async (signal) => {
	console.log(`[main] ${signal} — shutting down`)
	server.close()
	try {
		await bot?.close()
	} catch (err) {
		console.error('[main] error during shutdown', err)
	}
	process.exit(0)
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
