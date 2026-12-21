/**
 * Pull the readable text out of a Baileys WAMessage.
 * Handles plain text, extended text, media captions, and one level (or
 * more) of ephemeral / view-once / document-with-caption wrappers.
 * Returns null when the message carries no text (sticker, voice note, ...).
 */
export function extractMessageText(msg) {
	if (!msg || typeof msg !== 'object' || !msg.message) return null
	let content = msg.message
	for (let i = 0; i < 5; i++) {
		if (content.ephemeralMessage?.message) content = content.ephemeralMessage.message
		else if (content.viewOnceMessage?.message) content = content.viewOnceMessage.message
		else if (content.viewOnceMessageV2?.message) content = content.viewOnceMessageV2.message
		else if (content.documentWithCaptionMessage?.message) content = content.documentWithCaptionMessage.message
		else break
	}
	return (
		content.conversation ||
		content.extendedTextMessage?.text ||
		content.imageMessage?.caption ||
		content.videoMessage?.caption ||
		content.documentMessage?.caption ||
		null
	)
}
