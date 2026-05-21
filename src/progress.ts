export function progress(message: string): void {
  if (process.env.AI_SAST_PROGRESS === "0") {
    return;
  }
  process.stderr.write(`[ai-sast] ${message}\n`);
}

export async function withHeartbeat<T>(
  message: string,
  operation: Promise<T>,
  intervalMs = 10000
): Promise<T> {
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    progress(`${message} (${seconds}s elapsed)`);
  }, intervalMs);

  try {
    return await operation;
  } finally {
    clearInterval(timer);
  }
}
