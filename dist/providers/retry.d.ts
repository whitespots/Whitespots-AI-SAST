export declare function withRetries<T>(operation: () => Promise<T>, retries: number, timeoutMs: number): Promise<T>;
