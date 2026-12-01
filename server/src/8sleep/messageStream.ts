import binarySplit from 'binary-split';
import { Transform } from 'stream';

export class MessageReadTimeoutError extends Error {
  public constructor(timeoutMs: number) {
    super(`Timed out waiting for Franken response after ${timeoutMs}ms`);
    this.name = 'MessageReadTimeoutError';
  }
}

export class MessageStream {
  private readonly splitter: Transform;
  private readonly queue: Buffer[] = [];
  private ended = false;
  private error: unknown;

  public constructor(
    readable: NodeJS.ReadableStream,
    separator = Buffer.from('\n\n')
  ) {
    this.splitter = binarySplit(separator);
    this.splitter.on('data', (chunk: Buffer) => {
      this.queue.push(chunk);
    });
    this.splitter.on('end', () => {
      this.ended = true;
    });
    this.splitter.on('close', () => {
      this.ended = true;
    });
    this.splitter.on('error', (err: unknown) => {
      this.error = err;
    });

    readable.pipe(this.splitter);
    const streamState = readable as NodeJS.ReadableStream & {
      destroyed?: boolean;
      readableEnded?: boolean;
    };
    if (streamState.destroyed || streamState.readableEnded) {
      this.ended = true;
    }
    readable.on('close', () => {
      if (!this.splitter.writableEnded && !this.splitter.destroyed) {
        this.ended = true;
        this.splitter.destroy();
      }
    });
    readable.on('error', (error: Error) => {
      this.error = error;
      this.splitter.destroy(error);
    });
  }

  // Resolves on incoming data, stream end/close, or error so reads never hang on closed sockets.
  private waitForActivity(timeoutMs?: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      const onEvent = () => {
        if (timer) clearTimeout(timer);
        this.splitter.off('data', onEvent);
        this.splitter.off('end', onEvent);
        this.splitter.off('close', onEvent);
        this.splitter.off('error', onEvent);
        resolve();
      };

      this.splitter.on('data', onEvent);
      this.splitter.on('end', onEvent);
      this.splitter.on('close', onEvent);
      this.splitter.on('error', onEvent);

      if (timeoutMs && timeoutMs > 0) {
        timer = setTimeout(() => {
          this.splitter.off('data', onEvent);
          this.splitter.off('end', onEvent);
          this.splitter.off('close', onEvent);
          this.splitter.off('error', onEvent);
          reject(new MessageReadTimeoutError(timeoutMs));
        }, timeoutMs);
      }
    });
  }

  public async readMessage(timeoutMs?: number): Promise<Buffer> {
    while (true) {
      if (this.queue.length > 0) {
        return this.queue.shift() as Buffer;
      }

      if (this.error) {
        const err = this.error;
        this.error = undefined;
        throw err;
      }

      if (this.ended || this.splitter.destroyed) {
        throw new Error('stream ended');
      }

      await this.waitForActivity(timeoutMs);
    }
  }
}
