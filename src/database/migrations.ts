/**
 * Версии схемы IndexedDB задаются в db.ts через DB_VERSION.
 * Любое изменение структуры существующих хранилищ добавляется в onupgradeneeded
 * отдельным условным блоком по objectStoreNames.contains(), без удаления данных.
 */
export const DATABASE_MIGRATION_POLICY = "additive-only";
