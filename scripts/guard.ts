/**
 * Safety gate for legacy end-to-end scripts.
 *
 * These scripts talk to the real Firestore project and/or the Gemini API. They
 * used to run on `tsx scripts/<name>.ts` with no confirmation, which made an
 * accidental production mutation or paid AI run one command away.
 *
 * Any script that can write data or spend money must call
 * `requireLiveE2EConsent('<script name>')` before its first network call.
 * Local, offline unit/component tests never import this module.
 */

const CONSENT_ENV = 'ALLOW_LIVE_E2E';

export function requireLiveE2EConsent(scriptName: string): void {
  if (process.env.NODE_ENV === 'production') {
    console.error(
      `[${scriptName}] Refusing to run: NODE_ENV=production. Live E2E scripts are dev/staging only.`
    );
    process.exit(1);
  }

  if (process.env[CONSENT_ENV] !== 'true') {
    console.error(
      [
        `[${scriptName}] This script can mutate Firestore and/or call paid AI APIs.`,
        `Set ${CONSENT_ENV}=true to confirm you are targeting a non-production project.`,
        '',
        'PowerShell:',
        `  $env:${CONSENT_ENV}="true"; npx tsx scripts/${scriptName}.ts`,
        'bash:',
        `  ${CONSENT_ENV}=true npx tsx scripts/${scriptName}.ts`,
      ].join('\n')
    );
    process.exit(1);
  }
}
