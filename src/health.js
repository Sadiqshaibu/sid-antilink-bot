/**
 * Health endpoint for Render. GET /health → 200 {"ok": true, ...}.
 * Render pings this to know the service is alive; the keep-alive cron
 * hits it every 10 minutes for the same reason.
 */
import http from 'node:http'

export function startHealthServer(port, getStatus) {
	const server = http.createServer((req, res) => {
		if (req.method === 'GET' && req.url === '/health') {
			const body = JSON.stringify({
				ok: true,
				service: 'sid-antilink-bot',
				...(getStatus ? getStatus() : {}),
			})
			res.writeHead(200, { 'Content-Type': 'application/json' }).end(body)
		} else {
			res.writeHead(404).end()
		}
	})
	server.listen(port, () => {
		console.log(`[health] listening on :${port}`)
	})
	return server
}
