BEGIN;
-- Correct excess days on first paid periods that inherited up to seven trial days.
WITH first_paid_period AS (
  SELECT DISTINCT ON (r.company_id)
    r.company_id, r.reviewed_at + interval '720 hours' AS expires_at,
    r.izipay_attempt
  FROM platform_access_requests r
  WHERE r.status='active' AND r.deleted_at IS NULL AND r.reviewed_by='izipay'
    AND r.payment_reference IS NOT NULL AND r.reviewed_at IS NOT NULL
    AND r.plan IN ('basic','standard','pro','business','unlimited')
  ORDER BY r.company_id, r.reviewed_at DESC, r.id
)
UPDATE platform_companies c SET trial_expires_at=p.expires_at
FROM first_paid_period p
WHERE p.company_id=c.id AND c.deleted_at IS NULL AND c.status='active' AND c.id<>'sabero'
  AND c.trial_expires_at>p.expires_at AND c.trial_expires_at<=p.expires_at+interval '168 hours'
  AND p.izipay_attempt @> '{"renewal":true,"paid":true}'::jsonb
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(p.izipay_attempt->'history','[]'::jsonb)) AS previous(attempt)
    WHERE previous.attempt @> '{"paid":true}'::jsonb
  );
COMMIT;
