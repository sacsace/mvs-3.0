-- Run with psql -v ON_ERROR_STOP=1 -v tenant_id=... -v company_id=...
-- -v view_name=... -f power-bi-receivables.sql
-- Use a distinct view name for each authorized tenant/company pair.
BEGIN;
CREATE SCHEMA IF NOT EXISTS mvs_reporting;
CREATE VIEW mvs_reporting.:"view_name" WITH (security_barrier = true) AS
SELECT
    invoice.tenant_id,
    invoice.company_id,
    invoice.customer_id,
    customer.name AS customer_name,
    invoice.invoice_number,
    invoice.invoice_date,
    invoice.due_date,
    invoice.status,
    invoice.payment_status,
    invoice.total_amount AS invoice_total,
    GREATEST(CURRENT_DATE - invoice.due_date, 0) AS overdue_days,
    CASE
        WHEN invoice.due_date >= CURRENT_DATE THEN 'current'
        WHEN CURRENT_DATE - invoice.due_date <= 30 THEN '1-30'
        WHEN CURRENT_DATE - invoice.due_date <= 60 THEN '31-60'
        WHEN CURRENT_DATE - invoice.due_date <= 90 THEN '61-90'
        ELSE '91+'
    END AS aging_bucket
FROM public.invoices AS invoice
LEFT JOIN public.customers AS customer
    ON customer.id = invoice.customer_id
    AND customer.tenant_id = invoice.tenant_id
    AND customer.company_id = invoice.company_id
WHERE invoice.tenant_id = :'tenant_id'::integer
    AND invoice.company_id = :'company_id'::integer
    AND invoice.is_active
    AND (invoice.invoice_category IN ('regular', 'e_invoice') OR invoice.invoice_category IS NULL)
    AND invoice.status IS DISTINCT FROM 'paid'
    AND invoice.payment_status IS DISTINCT FROM 'paid';
COMMIT;
