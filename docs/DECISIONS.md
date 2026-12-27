# Decisions

## M0: Setup

**Prisma lives in `packages/db`, not `apps/api/prisma`.** The handbook puts it in the API, but the
worker also needs the database from M7. A shared package avoids one app importing from another.

**Prisma is pinned to 7.10.1.** The project is designed for Prisma 7. The `prisma` CLI's latest
release is 8, so an unpinned install would mix major versions.

**TypeScript is pinned to 6.0.3.** `typescript-eslint` 8.77 supports versions below 6.1.

**SeaweedFS stands in for S3 locally.** MinIO stopped publishing Docker images. The tests cover
signed URLs and CORS against SeaweedFS. Production uses real S3.

**Apps run on Node; only services run in Docker.** This keeps reloads fast on Windows.

**Integration tests use the Compose services with a separate database and bucket.** They run the
real migrations and never touch development data. CI uses the same Compose file.

**User ids are UUID version 7.** They cannot be guessed by counting, and being time-ordered they
keep the primary key index compact, unlike random version 4 ids.

**Redis uses `noeviction`.** BullMQ stores jobs in Redis, so evicting keys would lose work.
