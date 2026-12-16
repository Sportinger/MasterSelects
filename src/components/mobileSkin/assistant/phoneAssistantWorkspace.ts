import type { FlashBoardStore } from '../../../stores/flashboardStore';
import { Logger } from '../../../services/logger';
import { noteCaughtEditRejection } from '../../../services/editRejection';

const log = Logger.create('PhoneAssistantSheet');

type ChatWorkspaceStore = Pick<FlashBoardStore, 'aiWorkspaces' | 'activateAIWorkspace' | 'createAIWorkspace'>;

/**
 * Same chat workspace the desktop chat and /medium use, so all of them share one conversation. Choosing it
 * is a project write: a read-only tab refuses it, and the sheet still opens on the conversation shown now
 * with the read-only notice (3.4.3: the refusal closed the sheet as "Sheet failed").
 */
export function activatePrimaryChatWorkspace(flashBoard: ChatWorkspaceStore): void {
  const primaryChat = flashBoard.aiWorkspaces.find((workspace) => workspace.kind === 'chat');
  try {
    if (primaryChat) flashBoard.activateAIWorkspace(primaryChat.id);
    else flashBoard.createAIWorkspace({ kind: 'chat', title: 'Chat' });
  } catch (error) {
    if (!noteCaughtEditRejection(error, (message, data) => log.warn(message, data))) throw error;
  }
}
