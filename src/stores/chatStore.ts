import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

/** Chat with everyone in the project. Any other thread is named after the member at the other end. */
export const EVERYONE = 'all';
/** Not a thread of the project: the chat with the developer, which goes through the server. */
export const DEV = 'dev';
export interface ChatMessage {
  id: string; at: number; text: string;
  from: string; /** As the sender was called then. */ name: string;
  to: string;
  /** Members who were in the project when it was written. Nobody else ever receives it. */ audience: string[];
  own?: boolean; read?: boolean;
  /** Devices that have an own message. */ has?: string[];
}
export const threadOf = (message: ChatMessage): string => message.to === EVERYONE ? EVERYONE : message.own ? message.to : message.from;

interface ChatStore {
  /** Kept in this browser per room, never in the project. */
  messages: ChatMessage[];
  /** Open thread. */ thread: string | null;
  /** Arrived just now, shown for a moment. */ news: ChatMessage | null;
  /** Who is writing, by thread. */ typing: Record<string, { name: string }>;
}
export const CHAT_IDLE = { messages: [], thread: null, news: null, typing: {} } satisfies ChatStore;
export const useChatStore = create<ChatStore>()(subscribeWithSelector((): ChatStore => CHAT_IDLE));
