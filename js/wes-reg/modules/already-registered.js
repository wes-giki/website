/**
 * One registration per Google account: before showing a registration form,
 * check whether this account has already used it and, if so, go to My status.
 */
import { api } from '../core/api.js';

/** @param {'participant'|'ambassador'} kind  @returns {Promise<boolean>} true if redirecting */
export async function alreadyRegistered(kind) {
  try {
    const mine = await api.myStatus();
    if (mine && mine[kind]) {
      location.replace(`my-status.html?already=${kind}`);
      return true;
    }
  } catch {
    // If the check fails, show the form; the backend still refuses a second registration.
  }
  return false;
}
