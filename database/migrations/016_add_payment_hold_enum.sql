-- ============================================================================
-- 016_add_payment_hold_enum.sql
--
-- Phase 8: Add 'payment_hold' to reservation_status enum.
-- Separated into its own migration so subsequent migrations can safely
-- reference the new enum value without PostgreSQL's "unsafe use of new value"
-- transaction error.
-- ============================================================================

ALTER TYPE reservation_status ADD VALUE IF NOT EXISTS 'payment_hold';

