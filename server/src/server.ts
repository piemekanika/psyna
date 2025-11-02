import { join } from 'path'
import { mkdir } from 'fs/promises'
import { requireAuth } from './auth'
import {
	compareFileMaps,
	type FileInfo,
	sanitizeFileName,
	getStoredFilesInfo,
} from './fileUtils'

const UPLOAD_DIR = 'uploads'

// Ensure upload directory exists
async function ensureUploadDir() {
	try {
		await mkdir(UPLOAD_DIR, { recursive: true })
	} catch (error) {
		console.log('Upload directory already exists or cannot be created')
	}
}

const server = Bun.serve({
	port: 3000,
	async fetch(req) {
		const url = new URL(req.url)
		const method = req.method
		const path = url.pathname

		console.log(`${method} ${path}`)

		try {
			// Authentication check for all endpoints except health check
			if (path !== '/health') {
				const auth = await requireAuth(req.headers)
				if (!auth.isValid) {
					return new Response(JSON.stringify({ error: auth.error }), {
						status: 401,
						headers: { 'Content-Type': 'application/json' },
					})
				}
			}

			// Route handling
			if (path === '/health') {
				return new Response(JSON.stringify({ status: 'ok' }), {
					headers: { 'Content-Type': 'application/json' },
				})
			}

			if (path === '/sync/compare' && method === 'POST') {
				return handleSyncCompare(req)
			}

			if (path.startsWith('/files/') && method === 'GET') {
				return handleFileDownload(path)
			}

			if (path === '/files' && method === 'POST') {
				return handleFileUpload(req)
			}

			return new Response(JSON.stringify({ error: 'Not found' }), {
				status: 404,
				headers: { 'Content-Type': 'application/json' },
			})
		} catch (error) {
			console.error('Server error:', error)
			return new Response(
				JSON.stringify({ error: 'Internal server error' }),
				{
					status: 500,
					headers: { 'Content-Type': 'application/json' },
				},
			)
		}
	},
})

async function handleSyncCompare(req: Request): Promise<Response> {
	try {
		const clientFiles: FileInfo[] = (await req.json()) as FileInfo[]

		const comparison = await compareFileMaps(clientFiles, UPLOAD_DIR)

		return new Response(JSON.stringify(comparison), {
			headers: { 'Content-Type': 'application/json' },
		})
	} catch (error) {
		return new Response(JSON.stringify({ error: 'Invalid request body' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' },
		})
	}
}

async function handleFileDownload(path: string): Promise<Response> {
	const fileName = path.substring('/files/'.length)
	const sanitizedFileName = sanitizeFileName(fileName)
	const filePath = join(UPLOAD_DIR, sanitizedFileName)

	try {
		const file = Bun.file(filePath)
		if (!(await file.exists())) {
			return new Response(JSON.stringify({ error: 'File not found' }), {
				status: 404,
				headers: { 'Content-Type': 'application/json' },
			})
		}

		return new Response(file)
	} catch (error) {
		return new Response(JSON.stringify({ error: 'Error reading file' }), {
			status: 500,
			headers: { 'Content-Type': 'application/json' },
		})
	}
}

async function handleFileUpload(req: Request): Promise<Response> {
	try {
		const formData = await req.formData()

        // @ts-expect-error 
		const file = formData.get('file') as File

		if (!file) {
			return new Response(JSON.stringify({ error: 'No file provided' }), {
				status: 400,
				headers: { 'Content-Type': 'application/json' },
			})
		}

		const sanitizedFileName = sanitizeFileName(file.name)
		const filePath = join(UPLOAD_DIR, sanitizedFileName)

		// Convert File to Buffer and write to disk
		const arrayBuffer = await file.arrayBuffer()
		await Bun.write(filePath, arrayBuffer)

		// Get file info including hash
		const fileInfo = (await getStoredFilesInfo(UPLOAD_DIR)).find(
			(f) => f.fileName === sanitizedFileName,
		)

		return new Response(
			JSON.stringify({
				message: 'File uploaded successfully',
				file: fileInfo,
			}),
			{
				headers: { 'Content-Type': 'application/json' },
			},
		)
	} catch (error) {
		return new Response(JSON.stringify({ error: 'Error uploading file' }), {
			status: 500,
			headers: { 'Content-Type': 'application/json' },
		})
	}
}

// Initialize server
await ensureUploadDir()
console.log(`Server running on http://localhost:${server.port}`)
