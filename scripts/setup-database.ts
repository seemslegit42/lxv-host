#!/usr/bin/env bun
/**
 * Idempotent Appwrite TablesDB Schema Provisioner (`node-appwrite`)
 * Run live:     bun run scripts/setup-database.ts
 * Verify dry:   bun run scripts/setup-database.ts --dry-run
 */
import {
  AppwriteException,
  Client,
  Permission,
  RelationMutate,
  RelationshipType,
  Role,
  TablesDB,
  TablesDBIndexType,
} from 'node-appwrite';

const DRY_RUN = process.argv.includes('--dry-run');

function env(key: string, fallback = ''): string {
  return (process.env[key] ?? fallback).trim();
}

const ENDPOINT = env('APPWRITE_ENDPOINT', 'https://cloud.appwrite.io/v1');
const PROJECT_ID = env('APPWRITE_PROJECT_ID', 'verdigris-cloud-os');
const API_KEY = env('APPWRITE_API_KEY', '');
const DATABASE_ID = env('APPWRITE_DATABASE_ID', 'verdigris_webos_db');

interface PlannedTable {
  id: string;
  name: string;
  columns: Array<{
    kind: 'varchar' | 'text' | 'integer' | 'float' | 'boolean';
    key: string;
    size?: number;
    required: boolean;
    array?: boolean;
  }>;
  indexes: Array<{
    key: string;
    type: TablesDBIndexType;
    columns: string[];
  }>;
}

const PLANNED_TABLES: PlannedTable[] = [
  {
    id: 'projects',
    name: 'Projects',
    columns: [
      { kind: 'varchar', key: 'name', size: 255, required: true },
      { kind: 'text', key: 'description', required: false },
      { kind: 'varchar', key: 'status', size: 32, required: true },
      { kind: 'varchar', key: 'createdBy', size: 64, required: true },
      { kind: 'varchar', key: 'teamId', size: 64, required: false },
      { kind: 'varchar', key: 'fileIds', size: 64, required: false, array: true },
    ],
    indexes: [
      { key: 'idx_projects_owner', type: TablesDBIndexType.Key, columns: ['createdBy'] },
      { key: 'idx_projects_team', type: TablesDBIndexType.Key, columns: ['teamId'] },
    ],
  },
  {
    id: 'items',
    name: 'Items',
    columns: [
      { kind: 'varchar', key: 'title', size: 255, required: true },
      { kind: 'text', key: 'description', required: false },
      { kind: 'varchar', key: 'projectId', size: 64, required: false },
      { kind: 'varchar', key: 'createdBy', size: 64, required: true },
      { kind: 'varchar', key: 'teamId', size: 64, required: false },
    ],
    indexes: [
      { key: 'idx_items_owner', type: TablesDBIndexType.Key, columns: ['createdBy'] },
      { key: 'idx_items_team', type: TablesDBIndexType.Key, columns: ['teamId'] },
      { key: 'idx_items_project', type: TablesDBIndexType.Key, columns: ['projectId'] },
    ],
  },
  {
    id: 'feedback',
    name: 'User Feedback',
    columns: [
      { kind: 'integer', key: 'rating', required: true },
      { kind: 'varchar', key: 'title', size: 255, required: true },
      { kind: 'text', key: 'comment', required: true },
      { kind: 'varchar', key: 'area', size: 128, required: true },
      { kind: 'varchar', key: 'category', size: 64, required: true },
      { kind: 'varchar', key: 'sentiment', size: 32, required: true },
      { kind: 'varchar', key: 'status', size: 32, required: true },
      { kind: 'varchar', key: 'createdBy', size: 64, required: true },
    ],
    indexes: [
      { key: 'idx_feedback_status', type: TablesDBIndexType.Key, columns: ['status'] },
      { key: 'idx_feedback_category', type: TablesDBIndexType.Key, columns: ['category'] },
    ],
  },
];

async function ignoreAlreadyExists<T>(op: () => Promise<T>, label: string): Promise<T | null> {
  try {
    return await op();
  } catch (err) {
    if (err instanceof AppwriteException && err.code === 409) {
      console.log(`[setup-database] ${label} already exists (409), skipping.`);
      return null;
    }
    throw err;
  }
}

async function main(): Promise<void> {
  if (DRY_RUN) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          endpoint: ENDPOINT,
          projectId: PROJECT_ID,
          databaseId: DATABASE_ID,
          relationshipType: RelationshipType.OneToMany,
          onDelete: RelationMutate.SetNull,
          tables: PLANNED_TABLES.map((t) => ({
            id: t.id,
            columns: t.columns.map((c) => `${c.key}:${c.kind}`),
            indexes: t.indexes.map((i) => `${i.key}(${i.type})`),
          })),
        },
        null,
        2,
      ),
    );
    return;
  }

  if (!API_KEY) {
    console.error('[setup-database] APPWRITE_API_KEY is not set. Pass --dry-run to validate schema plan.');
    process.exit(1);
  }

  const client = new Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(API_KEY);
  const tablesDB = new TablesDB(client);

  await ignoreAlreadyExists(
    () =>
      tablesDB.create({
        databaseId: DATABASE_ID,
        name: 'Verdigris WebOS Core DB',
        enabled: true,
      }),
    `database ${DATABASE_ID}`,
  );

  for (const table of PLANNED_TABLES) {
    await ignoreAlreadyExists(
      () =>
        tablesDB.createTable({
          databaseId: DATABASE_ID,
          tableId: table.id,
          name: table.name,
          permissions: [Permission.read(Role.users()), Permission.create(Role.users())],
          rowSecurity: true,
        }),
      `table ${table.id}`,
    );

    for (const col of table.columns) {
      await ignoreAlreadyExists(async () => {
        switch (col.kind) {
          case 'varchar':
            return tablesDB.createVarcharColumn({
              databaseId: DATABASE_ID,
              tableId: table.id,
              key: col.key,
              size: col.size ?? 255,
              required: col.required,
              xarray: col.array,
            });
          case 'text':
            return tablesDB.createTextColumn({
              databaseId: DATABASE_ID,
              tableId: table.id,
              key: col.key,
              required: col.required,
            });
          case 'integer':
            return tablesDB.createIntegerColumn({
              databaseId: DATABASE_ID,
              tableId: table.id,
              key: col.key,
              required: col.required,
            });
          case 'float':
            return tablesDB.createFloatColumn({
              databaseId: DATABASE_ID,
              tableId: table.id,
              key: col.key,
              required: col.required,
            });
          case 'boolean':
            return tablesDB.createBooleanColumn({
              databaseId: DATABASE_ID,
              tableId: table.id,
              key: col.key,
              required: col.required,
            });
        }
      }, `column ${table.id}.${col.key}`);
    }

    for (const idx of table.indexes) {
      await ignoreAlreadyExists(
        () =>
          tablesDB.createIndex({
            databaseId: DATABASE_ID,
            tableId: table.id,
            key: idx.key,
            type: idx.type,
            columns: idx.columns,
          }),
        `index ${table.id}.${idx.key}`,
      );
    }
  }

  await ignoreAlreadyExists(
    () =>
      tablesDB.createRelationshipColumn({
        databaseId: DATABASE_ID,
        tableId: 'projects',
        relatedTableId: 'items',
        type: RelationshipType.OneToMany,
        twoWay: true,
        key: 'projectItems',
        twoWayKey: 'parentProject',
        onDelete: RelationMutate.SetNull,
      }),
    'relationship projects <-> items',
  );

  console.log('[setup-database] Schema provisioning completed cleanly.');
}

main().catch((err) => {
  console.error('[setup-database] Provisioning error:', err);
  process.exit(1);
});
