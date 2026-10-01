export interface RetryOptions {
  retries?: number;
  initialDelayMs?: number;
  factor?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
}

export function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retryWithBackoff<T>(
  operation: () => Promise<T> | PromiseLike<T> | T,
  options: RetryOptions = {}
): Promise<T> {
  const {
    retries = 2,
    initialDelayMs = 250,
    factor = 2,
    maxDelayMs = 2000,
    shouldRetry = () => true,
  } = options;

  let attempt = 0;

  while (true) {
    try {
      return await Promise.resolve(operation());
    } catch (error) {
      const canRetry = attempt < retries && shouldRetry(error);
      if (!canRetry) {
        throw error;
      }

      const waitMs = Math.min(initialDelayMs * factor ** attempt, maxDelayMs);
      await delay(waitMs);
      attempt += 1;
    }
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === 'string') return maybeMessage;
  }
  return 'Erro desconhecido.';
}
