import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { extractMessageText } from '../src/message.js'

const baseKey = { remoteJid: '123@g.us', id: 'ABC', participant: '23480@s.whatsapp.net', fromMe: false }

describe('extractMessageText', () => {
	it('reads plain conversation text', () => {
		assert.equal(
			extractMessageText({ key: baseKey, message: { conversation: 'hello https://x.com' } }),
			'hello https://x.com',
		)
	})

	it('reads extended text messages', () => {
		assert.equal(
			extractMessageText({ key: baseKey, message: { extendedTextMessage: { text: 'see google.com' } } }),
			'see google.com',
		)
	})

	it('reads image / video / document captions', () => {
		assert.equal(
			extractMessageText({ key: baseKey, message: { imageMessage: { caption: 'pic https://x.com' } } }),
			'pic https://x.com',
		)
		assert.equal(
			extractMessageText({ key: baseKey, message: { videoMessage: { caption: 'vid' } } }),
			'vid',
		)
		assert.equal(
			extractMessageText({ key: baseKey, message: { documentMessage: { caption: 'doc' } } }),
			'doc',
		)
	})

	it('unwraps ephemeral and view-once wrappers', () => {
		assert.equal(
			extractMessageText({
				key: baseKey,
				message: { ephemeralMessage: { message: { conversation: 'secret link google.com' } } },
			}),
			'secret link google.com',
		)
		assert.equal(
			extractMessageText({
				key: baseKey,
				message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'once' } } } },
			}),
			'once',
		)
	})

	it('returns null for messages with no text', () => {
		assert.equal(extractMessageText({ key: baseKey, message: { stickerMessage: {} } }), null)
		assert.equal(extractMessageText({ key: baseKey, message: { audioMessage: {} } }), null)
		assert.equal(extractMessageText({ key: baseKey }), null)
		assert.equal(extractMessageText(null), null)
	})
})
