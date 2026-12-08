import type { EntityKey } from '../../services/project/repository/contracts';
import { entityKey } from '../../services/project/repository/domains/jsonBoundary';

const COMMENTS = 'comments';
export const commentKey = (member: string, id: string): EntityKey => entityKey(COMMENTS, member, id);
/** Whether an object is a comment, of this member when given. */
export const isCommentKey = (key: EntityKey, member?: string): boolean => key.startsWith(member === undefined ? `${COMMENTS}/` : `${COMMENTS}/${encodeURIComponent(member)}/`);
