import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { shouldDeleteMessage, buildWarningMessage } from '../src/decide.js'

const WL = ['t.me/SiDUpdatE', 't.me/SiDUpdatE_TG', 'chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH']

describe('shouldDeleteMessage', () => {
	it('deletes a non-admin member posting a link', () => {
		assert.equal(
			shouldDeleteMessage({ text: 'check google.com', senderIsAdmin: false, senderIsOwner: false, whitelist: WL }),
			true,
		)
	})

	it('deletes a link hidden in a long message', () => {
		assert.equal(
			shouldDeleteMessage({
				text: 'hello everyone hope you are good, see this amazing offer https://spam.example',
				senderIsAdmin: false,
				senderIsOwner: false,
				whitelist: WL,
			}),
			true,
		)
	})

	it('does NOT delete an admin posting a link', () => {
		assert.equal(
			shouldDeleteMessage({ text: 'check google.com', senderIsAdmin: true, senderIsOwner: false, whitelist: WL }),
			false,
		)
	})

	it('does NOT delete the owner posting a link', () => {
		assert.equal(
			shouldDeleteMessage({ text: 'check google.com', senderIsAdmin: false, senderIsOwner: true, whitelist: WL }),
			false,
		)
	})

	it('does NOT delete a message with only whitelisted links', () => {
		assert.equal(
			shouldDeleteMessage({
				text: 'join our channel t.me/SiDUpdatE',
				senderIsAdmin: false,
				senderIsOwner: false,
				whitelist: WL,
			}),
			false,
		)
	})

	it('deletes when a message mixes whitelisted and other links', () => {
		assert.equal(
			shouldDeleteMessage({
				text: 't.me/SiDUpdatE and also google.com',
				senderIsAdmin: false,
				senderIsOwner: false,
				whitelist: WL,
			}),
			true,
		)
	})

	it('does NOT delete a message with no link', () => {
		assert.equal(
			shouldDeleteMessage({
				text: 'good morning everyone',
				senderIsAdmin: false,
				senderIsOwner: false,
				whitelist: WL,
			}),
			false,
		)
	})

	it('does NOT delete an empty message', () => {
		assert.equal(
			shouldDeleteMessage({ text: null, senderIsAdmin: false, senderIsOwner: false, whitelist: WL }),
			false,
		)
	})
})

describe('buildWarningMessage', () => {
	it('mentions the sender by number with the exact warning text', () => {
		const { text, mentions } = buildWarningMessage('2348012345678@s.whatsapp.net')
		assert.equal(
			text,
			"⚠️ @2348012345678, links are not allowed in this group. Please don't post links here.",
		)
		assert.deepEqual(mentions, ['2348012345678@s.whatsapp.net'])
	})

	it('handles a missing JID without crashing', () => {
		const { text, mentions } = buildWarningMessage('')
		assert.equal(text, "⚠️ Links are not allowed in this group. Please don't post links here.")
		assert.deepEqual(mentions, [])
	})
})
