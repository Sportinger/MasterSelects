// A Direct model the app-server cannot run. Which OpenAI models Codex may use depends on the account the
// app-server is signed in with (production: "The 'gpt-5.6-sol' model is not supported when using Codex with
// a ChatGPT account", code model_not_found, subreason model_not_in_accessible_catalog). The relay allows
// every OpenAI model, so the editor only learns it from this error. It becomes one typed error with a
// readable sentence: the chat moves on to another profile, and the raw provider JSON stays in the log.
// It is a fact about the server's account, not a failure of the editor: a warning, never an error group
// (3.7.6 reported it as "Codex Direct model is not available for the server account").

import { Logger } from '../logger';
import { resolveDirectModelProfile, type DirectModelProfileId } from './FlashBoardDirectModelProfile';

const log = Logger.create('FlashBoardDirectModelAvailability');

/** True for a provider answer that the requested model is not available to this account. */
export function isDirectModelNotAvailableText(text: string | null | undefined): boolean {
  if (!text) return false;
  const flat = text.replace(/\s+/g, ' ');
  if (/\bmodel_not_found\b|\bmodel_not_in_accessible_catalog\b/i.test(flat)) return true;
  if (/\bmodel\b.{0,80}\bis not supported when using Codex\b/i.test(flat)) return true;
  if (/\b(do|does) not have access to (the )?model\b/i.test(flat)) return true;
  return /\bThe model [`'"]?[\w.:-]{1,60}[`'"]? does not exist\b/i.test(flat);
}

export class DirectModelUnavailableError extends Error {
  readonly profileId: DirectModelProfileId;
  readonly model: string;

  /** `message` replaces the default sentence, e.g. with what to use instead; it is still this case. */
  constructor(profileId: DirectModelProfileId, message?: string) {
    const profile = resolveDirectModelProfile(profileId);
    super(message ?? `${profile.label} (${profile.model}) is not available for the Codex account on this server.`);
    this.name = 'DirectModelUnavailableError';
    this.profileId = profileId;
    this.model = profile.model;
  }
}

export function isDirectModelUnavailableError(error: unknown): error is DirectModelUnavailableError {
  return error instanceof DirectModelUnavailableError;
}

/** Short provider tokens (code, subreason); never free text from the answer. */
function providerTokens(rawText: string): string[] {
  return [...new Set(rawText.match(/\bmodel_not_found\b|\bmodel_not_in_accessible_catalog\b|\binvalid_request_error\b/gi) ?? [])]
    .map(token => token.toLowerCase());
}

/** Turns the raw provider answer into the typed error; the warning names model, profile and provider codes. */
export function directModelUnavailableError(profileId: DirectModelProfileId, rawText: string): DirectModelUnavailableError {
  const error = new DirectModelUnavailableError(profileId);
  log.warn(`${error.message} The run moves on to another profile if one is left.`, {
    model: error.model, profile: profileId, provider: providerTokens(rawText).join(','), answer: rawText.slice(0, 600),
  });
  return error;
}
