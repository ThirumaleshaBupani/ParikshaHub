-- Create the payment microservice database
-- during initial PostgreSQL setup.

SELECT 'CREATE DATABASE parikshahub_payments OWNER pariksha'
WHERE NOT EXISTS (
    SELECT 1
    FROM pg_database
    WHERE datname = 'parikshahub_payments'
)
\gexec