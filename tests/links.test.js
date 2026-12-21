import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
	extractLinks,
	containsLink,
	isWhitelistedLink,
	findNonWhitelistedLinks,
	normalizeLinkTarget,
} from '../src/links.js'

const WL = ['t.me/SiDUpdatE', 't.me/SiDUpdatE_TG', 'chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH']

describe('extractLinks', () => {
	it('finds https URLs with path and query', () => {
		assert.deepEqual(extractLinks('check https://example.com/path?x=1&y=2 out'), [
			'https://example.com/path?x=1&y=2',
		])
	})

	it('finds http URLs', () => {
		assert.deepEqual(extractLinks('go to http://example.com'), ['http://example.com'])
	})

	it('finds www. links', () => {
		assert.deepEqual(extractLinks('see www.google.com for more'), ['www.google.com'])
	})

	it('finds bare domains', () => {
		assert.deepEqual(extractLinks('visit example.com now'), ['example.com'])
		assert.deepEqual(extractLinks('sub.example.co.uk is the site'), ['sub.example.co.uk'])
	})

	it('finds WhatsApp/Telegram invite links without a scheme', () => {
		assert.deepEqual(extractLinks('join t.me/SiDUpdatE'), ['t.me/SiDUpdatE'])
		assert.deepEqual(extractLinks('join chat.whatsapp.com/AbCdEf123'), ['chat.whatsapp.com/AbCdEf123'])
		assert.deepEqual(extractLinks('call me wa.me/2348012345678'), ['wa.me/2348012345678'])
		assert.deepEqual(extractLinks('short one bit.ly/abc123'), ['bit.ly/abc123'])
	})

	it('finds links inside longer text', () => {
		assert.deepEqual(
			extractLinks('hello guys check this https://google.com and also example.org bye'),
			['https://google.com', 'example.org'],
		)
	})

	it('finds several links in one message', () => {
		assert.deepEqual(extractLinks('a.com b.org https://c.net'), ['a.com', 'b.org', 'https://c.net'])
	})

	it('strips trailing punctuation', () => {
		assert.deepEqual(extractLinks('see https://example.com.'), ['https://example.com'])
		assert.deepEqual(extractLinks('see https://example.com, ok?'), ['https://example.com'])
		assert.deepEqual(extractLinks('(https://example.com/foo)'), ['https://example.com/foo'])
		assert.deepEqual(extractLinks('link: example.com!'), ['example.com'])
	})

	it('matches uppercase links', () => {
		assert.deepEqual(extractLinks('SEE HTTPS://EXAMPLE.COM NOW'), ['HTTPS://EXAMPLE.COM'])
	})

	it('does NOT match emails', () => {
		assert.deepEqual(extractLinks('my email is test@example.com'), [])
		assert.deepEqual(extractLinks('mail me at first.last@mail.example.org please'), [])
	})

	it('does NOT match version numbers or times', () => {
		assert.deepEqual(extractLinks('version 2.0 is out'), [])
		assert.deepEqual(extractLinks('meet me at 10.30'), [])
		assert.deepEqual(extractLinks('my score is 99.5'), [])
	})

	it('does NOT match file names', () => {
		assert.deepEqual(extractLinks('open file.txt'), [])
		assert.deepEqual(extractLinks('see the note.md'), [])
	})

	it('does NOT match bare words or IPs', () => {
		assert.deepEqual(extractLinks('hello world'), [])
		assert.deepEqual(extractLinks('server 192.168.1.1 is down'), [])
		assert.deepEqual(extractLinks('just example'), [])
	})

	it('dedupes the same link', () => {
		assert.deepEqual(extractLinks('example.com and example.com again'), ['example.com'])
	})

	it('returns [] for empty / non-string input', () => {
		assert.deepEqual(extractLinks(''), [])
		assert.deepEqual(extractLinks(null), [])
		assert.deepEqual(extractLinks(undefined), [])
	})
})

describe('containsLink', () => {
	it('is true with a link and false without', () => {
		assert.equal(containsLink('see https://x.com'), true)
		assert.equal(containsLink('good morning all'), false)
	})
})

describe('normalizeLinkTarget', () => {
	it('strips scheme, www and trailing slash, lower-cases', () => {
		assert.equal(normalizeLinkTarget('https://www.T.me/SiDUpdatE/'), 't.me/sidupdate')
		assert.equal(normalizeLinkTarget('chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH'), 'chat.whatsapp.com/e0tegj8kpq06kuzbjpdssh')
	})
})

describe('isWhitelistedLink', () => {
	it('matches Sadiq’s own links with or without scheme', () => {
		assert.equal(isWhitelistedLink('https://t.me/SiDUpdatE', WL), true)
		assert.equal(isWhitelistedLink('t.me/SiDUpdatE', WL), true)
		assert.equal(isWhitelistedLink('https://www.t.me/SiDUpdatE_TG', WL), true)
		assert.equal(isWhitelistedLink('https://chat.whatsapp.com/E0Tegj8KPq06kUzBjPDSSH', WL), true)
	})

	it('matches links under a whitelisted path', () => {
		assert.equal(isWhitelistedLink('https://t.me/SiDUpdatE/123', WL), true)
	})

	it('does NOT match lookalike links', () => {
		assert.equal(isWhitelistedLink('https://t.me/SiDUpdatE2', WL), false)
		assert.equal(isWhitelistedLink('https://t.me/OtherChannel', WL), false)
		assert.equal(isWhitelistedLink('https://chat.whatsapp.com/OtherInvite', WL), false)
		assert.equal(isWhitelistedLink('https://google.com', WL), false)
	})
})

describe('findNonWhitelistedLinks', () => {
	it('returns only the bad links', () => {
		assert.deepEqual(findNonWhitelistedLinks('join t.me/SiDUpdatE and google.com', WL), ['google.com'])
	})

	it('returns [] when every link is whitelisted', () => {
		assert.deepEqual(findNonWhitelistedLinks('join t.me/SiDUpdatE or t.me/SiDUpdatE_TG', WL), [])
	})

	it('returns [] when there is no link at all', () => {
		assert.deepEqual(findNonWhitelistedLinks('good morning everyone', WL), [])
	})
})
