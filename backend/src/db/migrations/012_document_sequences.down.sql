-- Migration 012: Concurrency-Safe Document Reference Sequences Rollback
-- Direction: DOWN

DROP TABLE IF EXISTS document_sequences;

