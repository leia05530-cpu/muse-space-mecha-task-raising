import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  commanderName: text("commander_name").notNull().default(""),
  mechName: text("mech_name").notNull().default(""),
  companionName: text("companion_name").notNull().default(""),
  points: integer("points").notNull().default(0),
  affection: integer("affection").notNull().default(0),
  exp: integer("exp").notNull().default(0),
  onboarded: integer("onboarded").notNull().default(0),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  category: text("category").notNull().default("日常"),
  difficulty: integer("difficulty").notNull().default(1),
  daily: integer("daily").notNull().default(1),
  isExample: integer("is_example").notNull().default(0),
  archived: integer("archived").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const completions = sqliteTable("completions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  taskId: integer("task_id").notNull(),
  dateKey: text("date_key").notNull(),
  title: text("title").notNull(),
  points: integer("points").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const equipment = sqliteTable("equipment", {
  equipKey: text("equip_key").primaryKey(),
  level: integer("level").notNull().default(0),
});
