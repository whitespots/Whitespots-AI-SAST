export async function withRetries(operation, retries, timeoutMs) {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
        try {
            return await withTimeout(operation(), timeoutMs);
        }
        catch (error) {
            lastError = error;
            if (attempt < retries) {
                await sleep(250 * (attempt + 1));
            }
        }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
async function withTimeout(promise, timeoutMs) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await Promise.race([
            promise,
            new Promise((_, reject) => {
                controller.signal.addEventListener("abort", () => reject(new Error(`Provider timed out after ${timeoutMs}ms`)));
            })
        ]);
    }
    finally {
        clearTimeout(timeout);
    }
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
//# sourceMappingURL=retry.js.map