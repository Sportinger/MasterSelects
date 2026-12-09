const contextJsonSql = `CASE WHEN json_valid(context_json) THEN context_json ELSE '{}' END`;

/** Recognizable automation only; an unmatched agent is not proof of a human.
 * Keep these reports in D1, but separate them from product failure aggregates.
 * The server-observed user agent decides first. Client context can only add to it: automation that
 * sends a normal user agent still names itself there (navigator.webdriver, HeadlessChrome brand).
 * scripts/prod-error-ledger.mjs reads the same condition.
 */
export const automatedDiagnosticTrafficSql = `(
  lower(COALESCE(user_agent, '')) LIKE '%bot%'
  OR lower(COALESCE(user_agent, '')) LIKE '%spider%'
  OR lower(COALESCE(user_agent, '')) LIKE '%crawler%'
  OR lower(COALESCE(user_agent, '')) LIKE '%headlesschrome%'
  OR lower(COALESCE(user_agent, '')) LIKE '%meta-external%'
  OR lower(COALESCE(user_agent, '')) LIKE '%meta-webindexer%'
  OR lower(COALESCE(user_agent, '')) LIKE '%+http%'
  OR (lower(COALESCE(user_agent, '')) LIKE '%compatible;%' AND lower(COALESCE(user_agent, '')) NOT LIKE '%msie%')
  OR json_extract(${contextJsonSql}, '$.context.automation') IS NOT NULL
  OR COALESCE(json_extract(${contextJsonSql}, '$.context.userAgentData'), '') LIKE '%HeadlessChrome%'
)`;

export const nonAutomatedDiagnosticTrafficSql = `NOT ${automatedDiagnosticTrafficSql}`;

/** Report-only CSP observations: stored for security review, not runtime failures. Recognized by the
 * stored disposition (also on historic rows) and by failure code csp_report_only (rows since the CHECK fix).
 * scripts/prod-error-ledger.mjs reads the same condition.
 */
export const reportOnlyCspDiagnosticSql = `(COALESCE(component, '') = 'csp-report'
    AND (COALESCE(json_extract(${contextJsonSql}, '$.disposition'), '') = 'report'
      OR COALESCE(failure_code, '') = 'csp_report_only'))`;

/** Report-only CSP observations are not runtime failures, including historic rows
 * that were stored with outcome=failed. Preserve the records for security audits.
 */
export const productFailureDiagnosticTrafficSql = `${nonAutomatedDiagnosticTrafficSql}
  AND NOT ${reportOnlyCspDiagnosticSql}`;
