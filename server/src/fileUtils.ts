import { createHash } from 'crypto'
import { readdir, stat, readFile, writeFile, unlink } from 'fs/promises'
import { join, extname } from 'path'

export interface FileInfo {
	fileName: string
	hash: string
	lastUpdated: Date
	size: number
}

export interface SyncComparison {
	filesToDownload: string[]
	filesToUpload: string[]
	serverFiles: FileInfo[]
}

export async function calculateFileHash(filePath: string): Promise<string> {
	const fileBuffer = await readFile(filePath)
	const hash = createHash('sha1')
	hash.update(fileBuffer)
	return hash.digest('hex')
}

export async function getStoredFilesInfo(
	uploadDir: string,
): Promise<FileInfo[]> {
	try {
		const files = await readdir(uploadDir)
		const fileInfos: FileInfo[] = []

		for (const fileName of files) {
			const filePath = join(uploadDir, fileName)
			const fileStats = await stat(filePath)

			if (fileStats.isFile()) {
				const hash = await calculateFileHash(filePath)
				fileInfos.push({
					fileName,
					hash,
					lastUpdated: fileStats.mtime,
					size: fileStats.size,
				})
			}
		}

		return fileInfos
	} catch (error) {
		// If directory doesn't exist, return empty array
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return []
		}
		throw error
	}
}

export async function compareFileMaps(
	clientFiles: FileInfo[],
	uploadDir: string,
): Promise<SyncComparison> {
	const serverFiles = await getStoredFilesInfo(uploadDir)

	const serverFileMap = new Map(serverFiles.map((f) => [f.fileName, f]))
	const clientFileMap = new Map(clientFiles.map((f) => [f.fileName, f]))

	const filesToDownload: string[] = []
	const filesToUpload: string[] = []

	// Check files that need to be downloaded from server
	for (const [fileName, serverFile] of serverFileMap) {
		const clientFile = clientFileMap.get(fileName)

		if (!clientFile) {
			// File exists on server but not on client
			filesToDownload.push(fileName)
		} else if (clientFile.hash !== serverFile.hash) {
			// File exists on both but hashes differ
			if (serverFile.lastUpdated > clientFile.lastUpdated) {
				filesToDownload.push(fileName)
			} else {
				filesToUpload.push(fileName)
			}
		}
	}

	// Check files that need to be uploaded to server
	for (const [fileName, clientFile] of clientFileMap) {
		const serverFile = serverFileMap.get(fileName)

		if (!serverFile) {
			// File exists on client but not on server
			filesToUpload.push(fileName)
		}
		// Hash comparisons already handled above
	}

	return {
		filesToDownload,
		filesToUpload,
		serverFiles,
	}
}

export function sanitizeFileName(fileName: string): string {
	// Remove any path traversal attempts and special characters
	return fileName.replace(/[^a-zA-Z0-9.\-_]/g, '_')
}
