import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractAINodeParameterSchemaFromCode,
  mergeAINodeParamDefaults,
  validateAINodeGeneratedCode,
  type NodeGraphNode,
  type ClipCustomNodeConversationMessage,
} from '../../../../services/nodeGraph';
import { hasHostedAiSession, useAccountStore } from '../../../../stores/accountStore';
import { useTimelineStore } from '../../../../stores/timeline';
import type { TimelineClip } from '../../../../stores/timeline/types';
import { AINodeExposedParameters } from './AINodeExposedParameters';
import {
  appendConversationTurn,
  createAssistantChatContent,
  extractGeneratedNodeCode,
  generateAINodeResponse,
  type NodeAIGenerationAccess,
} from './aiNodeAuthoring';
import { AIPortDropdown } from './AIPortDropdown';
import { msg, plural, t } from '../../../../i18n';

export function CustomNodeParameters({ clip, node }: { clip: TimelineClip; node: NodeGraphNode }) {
  const definition = clip.nodeGraph?.customNodes?.find((candidate) => candidate.id === node.id);
  const updateClipAICustomNode = useTimelineStore((state) => state.updateClipAICustomNode);
  const hostedAIEnabled = useAccountStore((state) => state.hostedAIEnabled);
  const accountSession = useAccountStore((state) => state.session);
  const clips = useTimelineStore((state) => state.clips);
  const tracks = useTimelineStore((state) => state.tracks);
  const masterAudioState = useTimelineStore((state) => state.masterAudioState);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [codeDraft, setCodeDraft] = useState(definition?.ai.generatedCode ?? '');
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const copiedMessageTimeoutRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (copiedMessageTimeoutRef.current !== null) {
      window.clearTimeout(copiedMessageTimeoutRef.current);
    }
  }, []);
  useEffect(() => {
    setCodeDraft(definition?.ai.generatedCode ?? '');
  }, [definition?.id, definition?.ai.generatedCode]);

  const copyConversationMessage = useCallback(async (message: ClipCustomNodeConversationMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = message.content;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    setCopiedMessageId(message.id);
    if (copiedMessageTimeoutRef.current !== null) {
      window.clearTimeout(copiedMessageTimeoutRef.current);
    }
    copiedMessageTimeoutRef.current = window.setTimeout(() => {
      setCopiedMessageId(null);
      copiedMessageTimeoutRef.current = null;
    }, 900);
  }, []);
  if (!definition) {
    return <div className="node-workspace-inspector-empty">{t('Custom node not found')}</div>;
  }

  const access: NodeAIGenerationAccess = hasHostedAiSession(accountSession) && hostedAIEnabled
    ? { kind: 'hosted', label: msg('Cloud') }
    : { kind: 'none', label: msg('No AI') };
  const canSendPrompt = access.kind !== 'none' && definition.ai.prompt.trim().length > 0 && !isGenerating;
  const conversationCount = definition.ai.conversation?.length ?? 0;

  const sendPromptToAI = async () => {
    if (access.kind === 'none') {
      setGenerationError(t('Free AI credits are unavailable. Choose a plan to continue.'));
      return;
    }

    if (!definition.ai.prompt.trim() || isGenerating) {
      return;
    }

    setGenerationError(null);
    setIsGenerating(true);
    try {
      const prompt = definition.ai.prompt.trim();
      const response = await generateAINodeResponse(
        clip,
        definition,
        access,
        { clips, tracks, masterAudioState },
      );
      if (!response) {
        throw new Error(t('AI returned an empty response.'));
      }
      const generatedCode = extractGeneratedNodeCode(response);
      const assistantChatContent = createAssistantChatContent(response, generatedCode);
      const conversation = appendConversationTurn(definition, prompt, assistantChatContent, generatedCode ? 'code' : 'plan');

      if (!generatedCode) {
        updateClipAICustomNode(clip.id, definition.id, {
          ai: {
            prompt: '',
            plan: response,
            conversation: conversation.conversation,
            conversationSummary: conversation.conversationSummary,
            updatedAt: Date.now(),
          },
        });
        return;
      }

      const parameterSchema = extractAINodeParameterSchemaFromCode(generatedCode);
      updateClipAICustomNode(clip.id, definition.id, {
        status: 'ready',
        parameterSchema,
        params: mergeAINodeParamDefaults(parameterSchema, definition.params),
        ai: {
          prompt: '',
          generatedCode,
          conversation: conversation.conversation,
          conversationSummary: conversation.conversationSummary,
          updatedAt: Date.now(),
        },
      });
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : t('AI request failed.'));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="node-workspace-ai-node-editor">
      <div className="node-workspace-ai-top">
        <label className="node-workspace-field node-workspace-ai-name">
          <span>{t('AI Node')}</span>
          <input
            value={definition.label}
            onChange={(event) => updateClipAICustomNode(clip.id, definition.id, { label: event.target.value })}
          />
        </label>
        <AIPortDropdown title={t('Inputs')} ports={node.inputs} />
        <AIPortDropdown title={t('Outputs')} ports={node.outputs} />
        <AINodeExposedParameters clip={clip} definition={definition} />
      </div>

      <label className="node-workspace-field node-workspace-ai-code">
        <span>{t('Active Code')}</span>
        <textarea
          value={codeDraft}
          rows={5}
          spellCheck={false}
          onChange={(event) => setCodeDraft(event.target.value)}
          onBlur={(event) => {
            const code = event.target.value.trim();
            if (!code) {
              setGenerationError(null);
              updateClipAICustomNode(clip.id, definition.id, { ai: { generatedCode: '' } });
              return;
            }
            const generatedCode = extractGeneratedNodeCode(code);
            if (!generatedCode) {
              const validation = validateAINodeGeneratedCode(code);
              setGenerationError(validation.error ?? t('Active code was rejected by the node sandbox.'));
              setCodeDraft(definition.ai.generatedCode ?? '');
              return;
            }
            const parameterSchema = extractAINodeParameterSchemaFromCode(generatedCode);
            setGenerationError(null);
            updateClipAICustomNode(clip.id, definition.id, {
              status: 'ready',
              parameterSchema,
              params: mergeAINodeParamDefaults(parameterSchema, definition.params),
              ai: { generatedCode },
            });
          }}
        />
      </label>

      {generationError && (
        <div className="node-workspace-inline-error">{generationError}</div>
      )}

      <div className="node-workspace-ai-chat">
        <div className="node-workspace-ai-conversation">
          {(definition.ai.conversation?.length ?? 0) > 0 ? (
            definition.ai.conversation?.map((message) => (
              <div key={message.id} className={`node-workspace-ai-message node-workspace-ai-message-${message.role}`}>
                <button
                  type="button"
                  className={`node-workspace-ai-message-bubble${copiedMessageId === message.id ? ' copied' : ''}`}
                  title={t('Double-click to copy')}
                  onDoubleClick={() => void copyConversationMessage(message)}
                >
                  {copiedMessageId === message.id && (
                    <span className="node-workspace-ai-copy-tooltip">{t('Copied!')}</span>
                  )}
                  <div className="node-workspace-ai-message-meta">
                    <span>{message.role === 'user' ? t('You') : t('AI')}</span>
                    {message.kind === 'code' && <strong>{t('code activated')}</strong>}
                    {message.kind === 'plan' && <strong>{t('plan')}</strong>}
                  </div>
                  <div className="node-workspace-ai-message-content">{message.content}</div>
                </button>
              </div>
            ))
          ) : (
            <div className="node-workspace-ai-empty">{t('Ask this node what it should do.')}</div>
          )}
        </div>

        <div className="node-workspace-ai-compose">
          <textarea
            value={definition.ai.prompt}
            rows={3}
            placeholder={t('Message AI Node...')}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
                return;
              }

              if (event.ctrlKey || event.metaKey) {
                event.preventDefault();
                const target = event.currentTarget;
                const selectionStart = target.selectionStart;
                const selectionEnd = target.selectionEnd;
                const prompt = definition.ai.prompt;
                const nextPrompt = `${prompt.slice(0, selectionStart)}\n${prompt.slice(selectionEnd)}`;
                updateClipAICustomNode(clip.id, definition.id, {
                  ai: { prompt: nextPrompt },
                });
                requestAnimationFrame(() => {
                  target.selectionStart = selectionStart + 1;
                  target.selectionEnd = selectionStart + 1;
                });
                return;
              }

              event.preventDefault();
              void sendPromptToAI();
            }}
            onChange={(event) => updateClipAICustomNode(clip.id, definition.id, {
              ai: { prompt: event.target.value },
            })}
          />
          <button
            type="button"
            className="node-workspace-ai-send-button"
            disabled={!canSendPrompt}
            onClick={() => void sendPromptToAI()}
          >
            {isGenerating ? '...' : t('Send')}
          </button>
        </div>

        <div className="node-workspace-ai-footer">
          <span>{definition.status === 'ready' ? t('Ready') : t('Draft')}</span>
          <span>{conversationCount > 0 ? plural(conversationCount, '{count} messages', '{count} messages') : t(access.label)}</span>
          {access.kind === 'none' && <span>{t('Choose a plan to use AI')}</span>}
        </div>
      </div>
    </div>
  );
}
