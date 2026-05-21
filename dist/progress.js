export function progress(message) {
    if (process.env.AI_SAST_PROGRESS === "0") {
        return;
    }
    process.stderr.write(`[ai-sast] ${message}\n`);
}
export async function withHeartbeat(message, operation, intervalMs = 10000) {
    const startedAt = Date.now();
    const timer = setInterval(() => {
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        progress(`${message} (${seconds}s elapsed)`);
    }, intervalMs);
    try {
        return await operation;
    }
    finally {
        clearInterval(timer);
    }
}
//# sourceMappingURL=progress.js.map