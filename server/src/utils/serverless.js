const VERCEL_REQUEST_CONTEXT_SYMBOL = Symbol.for('@vercel/request-context');

/**
 * Maintient une tâche asynchrone en vie après l'envoi de la réponse HTTP sur Vercel Serverless
 * (via waitUntil du contexte de requête Vercel), sans jamais bloquer ni lever d'erreur.
 */
export function scheduleAfterResponse(promiseOrFactory) {
  const promise = Promise.resolve()
    .then(() => (typeof promiseOrFactory === 'function' ? promiseOrFactory() : promiseOrFactory))
    .catch(() => {});

  try {
    const reqCtx = globalThis[VERCEL_REQUEST_CONTEXT_SYMBOL]?.get?.();
    if (typeof reqCtx?.waitUntil === 'function') {
      reqCtx.waitUntil(promise);
    }
  } catch {
    // Hors Vercel ou contexte indisponible : la promesse s'exécute simplement en arrière-plan
  }

  return promise;
}
