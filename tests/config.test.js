import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig, normalizeGroupJid, DEFAULT_WHITELIST } from '../src/config.js'

describe('normalizeGroupJid', () => {
	it('appends @g.us to bare digits', () => {
		assert.equal(normalizeGroupJid('123456789'), '123456789@g.us')
	})

	it('leaves full JIDs alone', () => {
		assert.equal(normalizeGroupJid('123456789@g.us'), '123456789@g.us')
		assert.equal(normalizeGroupJid(''), '')
	})
})

describe('loadConfig', () => {
	it('uses Sadiq’s links as the default whitelist', () => {
		const cfg = loadConfig({})
		assert.deepEqual(cfg.whitelist, DEFAULT_WHITELIST)
		assert.deepEqual(cfg.whitelist, [
			't.me/SiDUpdatE',
			't.me/SiDUpdatE_TG',
			'chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH',
		])
	})

	it('parses env lists and normalises group JIDs', () => {
		const cfg = loadConfig({
			ALLOWED_GROUP_JIDS: '123456789, 987654321@g.us',
			OWNER_JIDS: '2348012345678@s.whatsapp.net',
			WHITELIST: 'example.com',
			PAIRING_NUMBER: '+234 801 234 5678',
			PORT: '8080',
		})
		assert.deepEqual(cfg.allowedGroupJids, ['123456789@g.us', '987654321@g.us'])
		assert.deepEqual(cfg.ownerJids, ['2348012345678@s.whatsapp.net'])
		assert.deepEqual(cfg.whitelist, ['example.com'])
		assert.equal(cfg.pairingNumber, '2348012345678')
		assert.equal(cfg.port, 8080)
	})

	it('defaults the port to 3000 and leaves WhatsApp on', () => {
		const cfg = loadConfig({})
		assert.equal(cfg.port, 3000)
		assert.equal(cfg.disableWhatsApp, false)
		assert.equal(cfg.redisUrl, null)
	})
})
