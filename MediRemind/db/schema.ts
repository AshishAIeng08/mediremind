import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export const records = sqliteTable("records", {
  id: integer("id").primaryKey(),
  version: integer("version").notNull(),
  body: text("body").notNull(),
  owner: text("owner"),
  windowStart: integer("window_start"),
  writes: integer("writes"),
});
