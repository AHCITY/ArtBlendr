import { pgTable, text, serial, integer, boolean, timestamp, jsonb, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export * from "./models/auth";
import { users } from "./models/auth";

export const artworks = pgTable("artworks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  content: jsonb("content").notNull(), // Konva JSON state
  previewImageUrl: text("preview_image_url"), // Base64 or URL
  ownerId: varchar("owner_id").notNull().references(() => users.id),
  isCollab: boolean("is_collab").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const privateMessages = pgTable("private_messages", {
  id: serial("id").primaryKey(),
  senderId: varchar("sender_id").notNull().references(() => users.id),
  receiverId: varchar("receiver_id").notNull().references(() => users.id),
  content: text("content").notNull(),
  isRead: boolean("is_read").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const userProgress = pgTable("user_progress", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id).unique(),
  data: jsonb("data").notNull().default({}), // Centralized account data
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertArtworkSchema = createInsertSchema(artworks).omit({ 
  id: true, 
  createdAt: true,
  ownerId: true 
});

export const matches = pgTable("matches", {
  id: serial("id").primaryKey(),
  initiatorId: varchar("initiator_id").notNull().references(() => users.id),
  targetId: varchar("target_id").notNull().references(() => users.id),
  artworkId: integer("artwork_id").notNull().references(() => artworks.id),
  status: text("status", { enum: ["pending", "accepted", "rejected"] }).default("pending").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const collaborationSessions = pgTable("collaboration_sessions", {
  id: serial("id").primaryKey(),
  artworkId: integer("artwork_id").notNull().references(() => artworks.id),
  createdAt: timestamp("created_at").defaultNow(),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => collaborationSessions.id),
  senderId: varchar("sender_id").notNull().references(() => users.id),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const friends = pgTable("friends", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  friendId: varchar("friend_id").notNull().references(() => users.id),
  status: text("status", { enum: ["pending", "accepted"] }).default("pending").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  type: text("type", { enum: ["collab_request", "like", "friend_request", "collab_accepted"] }).notNull(),
  fromId: varchar("from_id").references(() => users.id),
  referenceId: integer("reference_id"), // artworkId or matchId or sessionId
  isRead: boolean("is_read").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Types
export type Artwork = typeof artworks.$inferSelect;
export type InsertArtwork = z.infer<typeof insertArtworkSchema>;
export type Match = typeof matches.$inferSelect;
export type CollaborationSession = typeof collaborationSessions.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Friend = typeof friends.$inferSelect;
export type Notification = typeof notifications.$inferSelect;

export type CreateArtworkRequest = InsertArtwork;
export type UpdateArtworkRequest = Partial<InsertArtwork>;

// For swipe feed
export type ArtworkWithUser = Artwork & { 
  owner: { 
    id: string; 
    username: string; 
    profileImageUrl: string | null;
  } 
};
