import { Logger } from '../../logger';

const log = Logger.create('TabFiles'), ANSWER_MS = 3000;
type Message = { ask: string; media: string } | { answer: string; file: File };

/** Tabs of one browser hand each other the media file itself: no copy, no preview, and it stays readable when the other tab closes. */
export class TabFiles {
  private readonly channel: BroadcastChannel;
  private readonly waiting = new Map<string, (file: File | null) => void>();
  constructor(project: string, own: (media: string) => Promise<File | null>) {
    this.channel = new BroadcastChannel(`ms.collab.tab-files:${project}`);
    this.channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if ('answer' in data) { this.waiting.get(data.answer)?.(data.file); return; }
      own(data.media).then(file => { if (file) this.channel.postMessage({ answer: data.ask, file } satisfies Message); }).catch(error => log.info('Another tab asked for a file that cannot be read here', error));
    };
  }
  /** Null: no other tab has the file. */
  ask(media: string): Promise<File | null> {
    return new Promise(resolve => {
      const ask = crypto.randomUUID(), done = (file: File | null): void => { clearTimeout(timer); this.waiting.delete(ask); resolve(file); }, timer = setTimeout(() => done(null), ANSWER_MS);
      this.waiting.set(ask, done); this.channel.postMessage({ ask, media } satisfies Message);
    });
  }
  close(): void { for (const done of [...this.waiting.values()]) done(null); this.channel.close(); }
}
