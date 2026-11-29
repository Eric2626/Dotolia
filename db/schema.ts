import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export const users = sqliteTable("users", {
 id: text("id").primaryKey(), email: text("email").notNull(), name: text("name").notNull(), role: text("role").notNull().default("member"), expires: integer("expires").notNull().default(0), created: integer("created").notNull()
});
export const lessons = sqliteTable("lessons", {
 id: text("id").primaryKey(), title: text("title").notNull(), category: text("category").notNull(), level: text("level").notNull(), description: text("description").notNull(), duration: text("duration").notNull(), premium: integer("premium").notNull().default(0), videoKey: text("video_key"), videoType: text("video_type"), created: integer("created").notNull()
});
export const payments = sqliteTable("payments", {
 id: text("id").primaryKey(), userId: text("user_id").notNull(), reference: text("reference").notNull(), amount: integer("amount").notNull(), status: text("status").notNull().default("pending"), created: integer("created").notNull()
});
export const progress = sqliteTable("progress", {
 id: text("id").primaryKey(), userId: text("user_id").notNull(), lessonId: text("lesson_id").notNull(), created: integer("created").notNull()
});
export const settings = sqliteTable("settings", { key: text("key").primaryKey(), value: text("value").notNull() });
