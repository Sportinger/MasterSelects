import { answerRenderQuestion } from '../../services/collab/stage/renderConsent';
import { useCollabStore } from '../../stores/collabStore';
import { t } from '../../i18n';

/** Asks before this computer works for someone else, and shows it as long as it does. */
export function RenderRequests() {
  const questions = useCollabStore(state => state.renderQuestions),
    rendering = useCollabStore(state => state.rendering);
  return (
    <>
      {questions.map(({ id, name, kind, guest }) => (
        <div key={id} className="collab-message" role="alertdialog" aria-label={t('Render for someone else')}>
          <span>
            <strong>
              {kind === 'export'
                ? t('{name} wants to export on this computer', { name })
                : t('{name} wants to render on this computer', { name })}
            </strong>
            <small>
              {kind === 'export' ? t('The finished file goes to them.') : t('They see the project with your media.')}
              {guest && <> {t('Guest')}</>}
            </small>
          </span>
          <button
            type="button"
            className="collab-message-action"
            onPointerUp={event => event.currentTarget.blur()}
            onClick={() => answerRenderQuestion(id, true)}
          >
            {t('Allow')}
          </button>
          <button
            type="button"
            className="collab-message-quiet"
            onPointerUp={event => event.currentTarget.blur()}
            onClick={() => answerRenderQuestion(id, false)}
          >
            {t('Not now')}
          </button>
        </div>
      ))}
      {rendering.map(({ device, name, kind, percent }) => (
        <div key={`${kind}-${device}`} className="collab-message">
          <span>
            <strong>
              {kind === 'export' ? t('{name} exports on this computer', { name }) : t('{name} renders on this computer', { name })}
            </strong>
            {percent !== null && <small>{percent} %</small>}
          </span>
          <button
            type="button"
            className="collab-message-action"
            onPointerUp={event => event.currentTarget.blur()}
            onClick={() => {
              void import('../../services/collab/editorCollab').then(({ stopRendering }) =>
                stopRendering(device, kind),
              );
            }}
          >
            {t('Stop')}
          </button>
        </div>
      ))}
    </>
  );
}
