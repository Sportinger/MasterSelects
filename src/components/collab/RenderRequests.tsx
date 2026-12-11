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
              {name} wants to {kind === 'export' ? 'export' : 'render'} on this computer
            </strong>
            <small>
              {kind === 'export' ? 'The finished file goes to them.' : 'They see the project with your media.'}
              {guest && ' Guest'}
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
              {name} {kind === 'export' ? 'exports' : 'renders'} on this computer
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
