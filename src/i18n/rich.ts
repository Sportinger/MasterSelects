// A translated sentence with parts that are not text: a link, a bold word, a key cap.
// `tr('Hold {key} and drag', { key: <kbd>Alt</kbd> })` keeps the sentence in one piece, so a
// language can put the part where its grammar wants it. Kept apart from index.ts, which also runs
// where React does not.
import { Fragment, createElement, type ReactNode } from 'react';
import { t } from './index';

export function tr(text: string, parts: Readonly<Record<string, ReactNode>>): ReactNode {
  return t(text).split(/(\{\w+\})/).map((piece, index) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    return createElement(Fragment, { key: index }, name !== undefined && name in parts ? parts[name] : piece);
  });
}
