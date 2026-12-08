import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

/** Whether the assistant edits the open composition or a variant of it. Starts with Live in every session. */
export const useAgentSuggestionStore = create<{ suggest: boolean }>()(subscribeWithSelector((): { suggest: boolean } => ({ suggest: false })));
