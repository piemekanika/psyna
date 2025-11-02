interface AuthResult {
	isValid: boolean
	error?: string
}

async function getTokens(): Promise<string[]> {
	// Read and parse the TOML file
	const tomlContent = await Bun.file('.env.toml').text()
	const config = Bun.TOML.parse(tomlContent) as { TOKENS: string[] }

    console.log(config)

	return config.TOKENS ?? []
}

export async function authenticate(
	token: string | undefined,
): Promise<AuthResult> {
	if (!token) {
		return { isValid: false, error: 'No token provided' }
	}

	const validTokens = await getTokens()

	console.log(validTokens)

	if (!validTokens.includes(token)) {
		return { isValid: false, error: 'Invalid token' }
	}

	return { isValid: true }
}

export async function requireAuth(headers: Headers): Promise<AuthResult> {
	const authHeader = headers.get('authorization')
	if (!authHeader || !authHeader.startsWith('Bearer ')) {
		return {
			isValid: false,
			error: 'Missing or invalid Authorization header',
		}
	}

	const token = authHeader.substring(7)
	return authenticate(token)
}
