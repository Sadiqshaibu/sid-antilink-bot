/**
 * v1 decision logic for the SID anti-link bot. Pure functions — unit-tested.
 *
 * Flow: non-admin member posts a message with a non-whitelisted link
 *   → delete the message for everyone
 *   → send a warning in the group mentioning/tagging the sender
 *
 * Admins and the owner are always exempt. Messages with no link, or with
 * only whitelisted links, are left alone.
 */
import { findNonWhitelistedLinks } from './links.js'

/**
 * Should this message be deleted?
 * @param {object} opts
 * @param {string} opts.text - message text (may be null)
 * @param {boolean} opts.senderIsAdmin - sender is a group admin
 * @param {boolean} opts.senderIsOwner - sender is the owner (Sadiq)
 * @param {string[]} opts.whitelist - whitelisted link targets
 */
export function shouldDeleteMessage({ text, senderIsAdmin, senderIsOwner, whitelist = [] }) {
	if (!text) return false
	if (senderIsAdmin || senderIsOwner) return false
	return findNonWhitelistedLinks(text, whitelist).length > 0
}

/**
 * Build the warning message sent after a deletion.
 * WhatsApp renders a mention when the text contains @<number> and the
 * same JID is listed in `mentions`. The number is taken from the sender's
 * JID (e.g. 2348012345678@s.whatsapp.net → @2348012345678).
 *
 * The message is different each time the same person is warned:
 * `warningNumber` is 1 for their first warning, 2 for the next, and so
 * on, cycling through the variants below.
 *
 * @param {string} senderJid - sender's WhatsApp JID
 * @param {number} warningNumber - which warning this is (1-based)
 * @returns {{ text: string, mentions: string[] }}
 */
const WARNING_TEMPLATES = [
	'links are not allowed in this group. Please don\'t post links here.',
	'links are not allowed in this group. Your message was deleted.',
	'this is a reminder: links are not allowed in this group.',
	'you have posted links here before. Links are not allowed in this group.',
	'links are not allowed in this group. Any further links will keep being deleted.',
]

export function buildWarningMessage(senderJid, warningNumber = 1) {
	const number = String(senderJid || '').split('@')[0].replace(/[^0-9]/g, '')
	const template = WARNING_TEMPLATES[(Math.max(1, warningNumber) - 1) % WARNING_TEMPLATES.length]
	const text = number ? `⚠️ @${number}, ${template}` : `⚠️ ${template[0].toUpperCase()}${template.slice(1)}`
	return { text, mentions: senderJid ? [senderJid] : [] }
}
