import { beforeEach, describe, expect, it } from 'vitest';
import { collabIdle, useCollabStore } from '../../src/stores/collabStore';
import { reportDanglingProjectEntry, resetDanglingProjectEntryReports } from '../../src/services/project/repository/transaction/projectRepairNotice';

describe('project repair notice', () => {
  beforeEach(() => { resetDanglingProjectEntryReports(); useCollabStore.setState({ messages: [] }); });
  it('says once that a missing track was left out, and the note survives when sharing starts', () => {
    useCollabStore.setState({ messages: [{ id: 'room', text: 'About the last room' }] });
    for (let time = 0; time < 3; time++) reportDanglingProjectEntry('membership/comp/tracks', 'track/comp/gone');
    const repairs = useCollabStore.getState().messages.filter(message => message.text.startsWith('Project repaired'));
    expect(repairs).toHaveLength(1);
    expect(repairs[0]!.text).toBe('Project repaired: a track that no longer existed was removed from the tracks list');
    // Opening a shared project repairs first and starts the room after; the room start must not drop the note.
    expect(collabIdle(useCollabStore.getState()).messages.map(message => message.id)).toEqual([repairs[0]!.id]);
  });
});
