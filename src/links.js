/**
 * Link detection + whitelist matching for the SID anti-link bot.
 *
 * Pure functions, no WhatsApp dependency — fully unit-tested.
 *
 * What counts as a link:
 *  - http:// and https:// URLs (any host)
 *  - www. URLs
 *  - bare domains with a real, common TLD (t.me/..., wa.me/..., chat.whatsapp.com/...,
 *    example.com, sub.example.co.uk, bit.ly/abc, ...)
 *
 * What deliberately does NOT count:
 *  - email addresses (test@example.com)
 *  - version numbers / times (version 2.0, meet at 10.30)
 *  - file names with a non-TLD suffix (file.txt)
 *  - bare words, bare IP addresses
 */

// Common real TLDs. The bare-domain pattern only fires for these, so
// "file.txt" or "note.md" never triggers while real links do.
const COMMON_TLDS = [
	'com', 'net', 'org', 'io', 'me', 'co', 'ai', 'app', 'dev', 'xyz',
	'info', 'biz', 'online', 'site', 'club', 'live', 'chat', 'link',
	'top', 'vip', 'fun', 'gg', 'ly', 'to', 'tv', 'cc', 'fm', 'am',
	'sh', 'us', 'uk', 'de', 'fr', 'es', 'it', 'nl', 'be', 'gl',
	'ru', 'ua', 'tr', 'ng', 'gh', 'ke', 'za', 'in', 'pk', 'bd',
	'br', 'ar', 'cl', 'mx', 'ca', 'au', 'nz', 'jp', 'kr', 'cn',
	'mobi', 'name', 'pro', 'asia', 'tel', 'jobs', 'travel', 'world',
	'store', 'tech', 'news', 'media', 'digital', 'network', 'today',
	'email', 'group', 'social', 'money', 'pay', 'bet', 'shop', 'blog',
	'page', 'lol', 'icu', 'buzz', 'one', 'run', 'cfd', 'sbs', 'lat',
]
const TLD_ALT = COMMON_TLDS.join('|')

// Characters that basically never end a real URL in a chat message.
const TRAILING_PUNCT = /[.,;:!?'"'\]}>]+$/

const SCHEME_RE = new RegExp(`https?://[^\\s<>"'()\\[\\]{}]+`, 'gi')
const WWW_RE = /www\.[^\s<>"'()[\]{}]+/gi
const BARE_DOMAIN_RE = new RegExp(
	`(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${TLD_ALT})\\b(?:/[^\\s<>"'()\\[\\]{}]*)?`,
	'gi',
)

/** Strip trailing punctuation that is almost never part of a pasted URL. */
function cleanLink(raw) {
	let link = raw.replace(TRAILING_PUNCT, '')
	// A trailing ")" is usually the writer's bracket, unless the URL itself
	// contains an opening "(" (e.g. Wikipedia links).
	while (link.endsWith(')') && !link.includes('(')) {
		link = link.slice(0, -1)
	}
	return link
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
	return aStart < bEnd && bStart < aEnd
}

/**
 * Find every link in a message. Returns the cleaned link strings,
 * de-duplicated (case-insensitive), in order of appearance.
 */
export function extractLinks(text) {
	if (!text || typeof text !== 'string') return []
	const found = [] // { link, start, end }
	const seen = new Set()

	const add = (raw, start) => {
		const link = cleanLink(raw)
		if (!link) return
		const end = start + link.length
		if (found.some((f) => rangesOverlap(f.start, f.end, start, end))) return
		const key = link.toLowerCase()
		if (seen.has(key)) return
		seen.add(key)
		found.push({ link, start, end })
	}

	for (const m of text.matchAll(SCHEME_RE)) {
		add(m[0], m.index)
	}
	for (const m of text.matchAll(WWW_RE)) {
		// "test@www.example.com" is an email-ish string, not a link.
		const prev = m.index > 0 ? text[m.index - 1] : ''
		if (prev === '@' || /[\w]/.test(prev)) continue
		add(m[0], m.index)
	}
	for (const m of text.matchAll(BARE_DOMAIN_RE)) {
		// "test@example.com" is an email, not a link.
		const prev = m.index > 0 ? text[m.index - 1] : ''
		if (prev === '@' || /[\w.]/.test(prev)) continue
		add(m[0], m.index)
	}

	found.sort((a, b) => a.start - b.start)
	return found.map((f) => f.link)
}

/** True when the text contains at least one link. */
export function containsLink(text) {
	return extractLinks(text).length > 0
}

/**
 * Normalise a link or whitelist entry to "host/path" — no scheme, no
 * leading www., no trailing slash, lower-cased — so comparisons are
 * scheme/case-insensitive. (Whitelist invite codes are compared
 * lower-cased on both sides, so they still match exactly.)
 */
export function normalizeLinkTarget(link) {
	let s = String(link || '').trim().toLowerCase()
	s = s.replace(/^(https?:\/\/)?(www\.)?/, '')
	s = s.replace(/\/+$/, '')
	return s
}

/**
 * True when a link is covered by the whitelist. An entry matches itself
 * and anything under its path: "t.me/SiDUpdatE" whitelists
 * "t.me/SiDUpdatE" and "t.me/SiDUpdatE/123", but NOT "t.me/SiDUpdatE2".
 */
export function isWhitelistedLink(link, whitelist = []) {
	const target = normalizeLinkTarget(link)
	if (!target) return false
	return whitelist.some((entry) => {
		const e = normalizeLinkTarget(entry)
		if (!e) return false
		return target === e || target.startsWith(e + '/')
	})
}

/** Links in the text that are NOT whitelisted. Empty array = nothing to do. */
export function findNonWhitelistedLinks(text, whitelist = []) {
	return extractLinks(text).filter((link) => !isWhitelistedLink(link, whitelist))
}
