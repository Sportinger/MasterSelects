import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import {
  clearStoredDevChatConversationId,
  fetchDevChatMessages,
  getStoredDevChatConversationId,
  getStoredDevChatConversations,
  MAX_DEV_CHAT_PENDING_IDS_PER_REQUEST,
  sendDevChatMessage,
  storeDevChatConversationId,
  type DevChatMessage,
  type FetchDevChatMessagesResponse,
  type SendDevChatMessageResponse,
} from '../../services/devChatService';

const POLL_INTERVAL_MS = 3_000;

export interface DevChatConversationOptions {
  /** Holds unsent text while the window is closed. */
  kept?: UnsentDevMessage;
  onMessagesSeen?: (
    conversationId: string,
    messages: DevChatMessage[],
    cursor: number,
  ) => void;
  fetchMessages?: (
    conversationId: string,
    after?: number,
    signal?: AbortSignal,
    pendingIds?: number[],
  ) => Promise<FetchDevChatMessagesResponse>;
  sendMessage?: (
    message: string,
    conversationId?: string,
    clientMessageId?: string,
  ) => Promise<SendDevChatMessageResponse>;
}

interface PendingClientMessage {
  clientMessageId: string;
  draft: string;
}

function getPendingMessageBatch(
  pendingMessageIds: Set<number>,
  offset: number,
): { ids: number[]; nextOffset: number } {
  const sortedIds = [...pendingMessageIds].sort((a, b) => a - b);
  if (sortedIds.length <= MAX_DEV_CHAT_PENDING_IDS_PER_REQUEST) {
    return { ids: sortedIds, nextOffset: 0 };
  }

  const start = offset % sortedIds.length;
  const ids = Array.from(
    { length: MAX_DEV_CHAT_PENDING_IDS_PER_REQUEST },
    (_, index) => sortedIds[(start + index) % sortedIds.length],
  );
  return {
    ids,
    nextOffset: (start + MAX_DEV_CHAT_PENDING_IDS_PER_REQUEST) % sortedIds.length,
  };
}

function mergeMessages(current: DevChatMessage[], incoming: DevChatMessage[]): DevChatMessage[] {
  if (incoming.length === 0) return current;

  const messagesById = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    const existing = messagesById.get(message.id);
    const incomingStatus = message.deliveryStatus === 'pending' ? 'pending' : 'delivered';
    messagesById.set(message.id, {
      ...message,
      deliveryStatus: existing?.deliveryStatus === 'delivered'
        ? 'delivered'
        : incomingStatus,
    });
  }
  return [...messagesById.values()].sort((a, b) => a.id - b.id);
}

function getReadableError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

export interface UnsentDevMessage {
  draft: string;
  pending: PendingClientMessage | null;
}

/** One conversation with the developer. The Info dialog and the Dev tab of the project chat both show it. */
export function useDevChatConversation({
  kept,
  onMessagesSeen,
  fetchMessages = fetchDevChatMessages,
  sendMessage = sendDevChatMessage,
}: DevChatConversationOptions) {
  const pollGenerationRef = useRef(0);
  const unsent = useRef<UnsentDevMessage>(kept ?? { draft: '', pending: null });
  const [conversationId, setConversationId] = useState(getStoredDevChatConversationId);
  const [storedConversations, setStoredConversations] = useState(
    getStoredDevChatConversations,
  );
  const [messages, setMessages] = useState<DevChatMessage[]>([]);
  const [draft, showDraft] = useState(kept?.draft ?? '');
  const setDraft = (value: string): void => {
    unsent.current.draft = value;
    showDraft(value);
  };
  const [pollError, setPollError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(conversationId));
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!conversationId) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    const pollGeneration = ++pollGenerationRef.current;
    let cursor = 0;
    let isActive = true;
    let pollInFlight = false;
    const pendingMessageIds = new Set<number>();
    let pendingMessageOffset = 0;

    const poll = async () => {
      if (pollInFlight || !isActive) return;
      pollInFlight = true;

      try {
        const pendingBatch = getPendingMessageBatch(
          pendingMessageIds,
          pendingMessageOffset,
        );
        pendingMessageOffset = pendingBatch.nextOffset;
        const response = await fetchMessages(
          conversationId,
          cursor,
          controller.signal,
          pendingBatch.ids,
        );
        if (!isActive || pollGenerationRef.current !== pollGeneration) return;

        cursor = Math.max(cursor, response.cursor);
        onMessagesSeen?.(
          response.conversationId,
          response.messages,
          response.cursor,
        );
        for (const message of response.messages) {
          if (message.deliveryStatus === 'pending') {
            pendingMessageIds.add(message.id);
          } else {
            pendingMessageIds.delete(message.id);
          }
        }
        setMessages((current) => mergeMessages(current, response.messages));
        setPollError(null);

        if (response.messages.length > 0) {
          const firstMessage = response.messages[0];
          const firstUserMessage = response.messages.find(
            (message) => message.sender === 'user',
          );
          storeDevChatConversationId(response.conversationId, {
            createdAt: firstMessage.createdAt,
            preview: firstUserMessage?.message,
          });
          setStoredConversations(getStoredDevChatConversations());
        }

        if (response.conversationId !== conversationId) {
          setConversationId(response.conversationId);
        }
      } catch (pollError) {
        if (
          !controller.signal.aborted
          && isActive
          && pollGenerationRef.current === pollGeneration
        ) {
          setPollError(getReadableError(
            pollError,
            t('Could not load the conversation. Please check your connection and try again.'),
          ));
        }
      } finally {
        if (isActive && pollGenerationRef.current === pollGeneration) {
          setIsLoading(false);
        }
        pollInFlight = false;
      }
    };

    void poll();
    const pollTimer = window.setInterval(() => void poll(), POLL_INTERVAL_MS);

    return () => {
      isActive = false;
      controller.abort();
      window.clearInterval(pollTimer);
    };
  }, [conversationId, fetchMessages, onMessagesSeen]);

  const startConversation = () => {
    pollGenerationRef.current += 1;
    unsent.current.pending = null;
    clearStoredDevChatConversationId();
    setStoredConversations(getStoredDevChatConversations());
    setConversationId(undefined);
    setMessages([]);
    setDraft('');
    setPollError(null);
    setSendError(null);
    setIsLoading(false);
  };

  const selectConversation = (nextConversationId: string) => {
    if (!nextConversationId) {
      startConversation();
      return;
    }
    if (nextConversationId === conversationId) return;

    pollGenerationRef.current += 1;
    unsent.current.pending = null;
    storeDevChatConversationId(nextConversationId);
    setStoredConversations(getStoredDevChatConversations());
    setConversationId(nextConversationId);
    setMessages([]);
    setDraft('');
    setPollError(null);
    setSendError(null);
    setIsLoading(true);
  };

  const send = async (): Promise<void> => {
    const message = draft.trim();
    if (isSending || !message) return;

    setSendError(null);
    setIsSending(true);

    try {
      const pendingClientMessage = unsent.current.pending;
      const clientMessageId = pendingClientMessage?.draft === draft
        ? pendingClientMessage.clientMessageId
        : crypto.randomUUID();
      unsent.current.pending = { clientMessageId, draft };
      const response = await sendMessage(message, conversationId, clientMessageId);
      unsent.current.pending = null;
      storeDevChatConversationId(response.conversationId, {
        createdAt: response.message.createdAt,
        preview: message,
      });
      setStoredConversations(getStoredDevChatConversations());
      setMessages((current) => mergeMessages(current, [response.message]));
      setDraft('');

      if (response.conversationId !== conversationId) {
        setConversationId(response.conversationId);
      }
    } catch (sendError) {
      setSendError(getReadableError(
        sendError,
        t('Could not send your message. Please check your connection and try again.'),
      ));
    } finally {
      setIsSending(false);
    }
  };

  const write = (value: string): void => {
    unsent.current.pending = null;
    setDraft(value);
    if (sendError) setSendError(null);
  };

  return {
    conversationId,
    storedConversations,
    messages,
    draft,
    isLoading,
    isSending,
    sendError,
    error: sendError ?? pollError,
    write,
    send,
    startConversation,
    selectConversation,
  };
}
