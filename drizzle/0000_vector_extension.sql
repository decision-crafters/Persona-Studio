-- Custom migration: enable pgvector before any vector(1536) column is created (research R3).
CREATE EXTENSION IF NOT EXISTS vector;
