import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A small saved copy of what each service answered, so an interrupted import
 * carries on where it stopped. One JSON record per line; the last one wins.
 */
export class Cache {
  private entries = new Map<string, { t: number; v: unknown }>();
  private file: string;

  constructor(dir: string, name: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, `${name}.jsonl`);
    if (!existsSync(this.file)) return;
    let lines = 0;
    for (const line of readFileSync(this.file, 'utf8').split('\n')) {
      if (!line) continue;
      lines++;
      try {
        const { k, t, v } = JSON.parse(line);
        this.entries.set(k, { t, v });
      } catch {
        // A half-written last line from an interrupted run. It is fetched again.
      }
    }
    if (lines > this.entries.size) {
      writeFileSync(this.file, [...this.entries].map(([k, e]) => JSON.stringify({ k, ...e }) + '\n').join(''));
    }
  }

  get<T>(key: string, maxAgeDays: number): T | undefined {
    const entry = this.entries.get(key);
    if (!entry || Date.now() - entry.t > maxAgeDays * 86_400_000) return undefined;
    return entry.v as T;
  }

  set(key: string, value: unknown): void {
    const entry = { t: Date.now(), v: value };
    this.entries.set(key, entry);
    appendFileSync(this.file, JSON.stringify({ k: key, ...entry }) + '\n');
  }
}
