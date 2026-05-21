export declare function progress(message: string): void;
export declare function withHeartbeat<T>(message: string, operation: Promise<T>, intervalMs?: number): Promise<T>;
