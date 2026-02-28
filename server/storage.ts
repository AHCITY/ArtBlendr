import { db } from "./db";
import { eq, and, desc, or, ne } from "drizzle-orm";
import { 
  users, artworks, matches, collaborationSessions, messages, friends, notifications,
  type User, type Artwork, type InsertArtwork, 
  type Match, type CollaborationSession, type Message, type Friend, type Notification
} from "@shared/schema";
import { authStorage } from "./replit_integrations/auth/storage";

export interface IStorage {
  // Auth
  getUser(id: string): Promise<User | undefined>;
  getUsers(): Promise<User[]>;
  getUserByUsername(username: string): Promise<User | undefined>;
  
  // Artworks
  getArtworks(): Promise<(Artwork & { owner: User })[]>;
  getArtwork(id: number): Promise<Artwork | undefined>;
  createArtwork(artwork: InsertArtwork & { ownerId: string, previewImageUrl?: string }): Promise<Artwork>;
  updateArtworkContent(id: number, content: any, previewImageUrl?: string): Promise<Artwork>;

  // Private Messages
  createPrivateMessage(senderId: string, receiverId: string, content: string): Promise<any>;
  getPrivateMessages(userId1: string, userId2: string): Promise<any[]>;

  // User Progress / Account Data
  getUserProgress(userId: string): Promise<any>;
  updateUserProgress(userId: string, data: any): Promise<any>;

  // Matches
  createMatch(initiatorId: string, targetId: string, artworkId: number): Promise<Match>;
  getPendingMatches(userId: string): Promise<(Match & { artwork: Artwork, initiator: User })[]>;
  getMatch(id: number): Promise<Match | undefined>;
  updateMatchStatus(id: number, status: "accepted" | "rejected"): Promise<Match>;

  // Collaboration
  createCollaborationSession(artworkId: number): Promise<CollaborationSession>;
  getCollaborationSession(id: number): Promise<(CollaborationSession & { artwork: Artwork }) | undefined>;
  
  // Messages
  createMessage(sessionId: number, senderId: string, content: string): Promise<Message>;
  getMessages(sessionId: number): Promise<(Message & { sender: User })[]>;

  // Friends
  addFriend(userId: string, friendId: string): Promise<Friend>;
  getFriends(userId: string): Promise<User[]>;
  getPendingFriendRequests(userId: string): Promise<(Friend & { user: User })[]>;
  updateFriendStatus(id: number, status: "accepted"): Promise<Friend>;

  // Notifications
  createNotification(notification: Omit<Notification, "id" | "createdAt" | "isRead">): Promise<Notification>;
  getNotifications(userId: string): Promise<(Notification & { from: User | null })[]>;
  markNotificationRead(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  getUser(id: string): Promise<User | undefined> {
    return authStorage.getUser(id);
  }

  async getUsers(): Promise<User[]> {
    return await db.select().from(users);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.firstName, username)); // Using firstName as username for now
    return user;
  }

  async getArtworks(): Promise<(Artwork & { owner: User })[]> {
    const results = await db.select().from(artworks)
      .leftJoin(users, eq(artworks.ownerId, users.id))
      .orderBy(desc(artworks.createdAt));
    return results.map(r => ({ ...r.artworks, owner: r.users! }));
  }

  async getArtwork(id: number): Promise<Artwork | undefined> {
    const [artwork] = await db.select().from(artworks).where(eq(artworks.id, id));
    return artwork;
  }

  async createArtwork(insertArtwork: InsertArtwork & { ownerId: string, previewImageUrl?: string }): Promise<Artwork> {
    const [artwork] = await db.insert(artworks).values(insertArtwork).returning();
    return artwork;
  }

  async updateArtworkContent(id: number, content: any, previewImageUrl?: string): Promise<Artwork> {
    const [updated] = await db.update(artworks)
      .set({ content, previewImageUrl })
      .where(eq(artworks.id, id))
      .returning();
    return updated;
  }

  async createPrivateMessage(senderId: string, receiverId: string, content: string): Promise<any> {
    const [msg] = await db.insert(privateMessages).values({ senderId, receiverId, content }).returning();
    return msg;
  }

  async getPrivateMessages(userId1: string, userId2: string): Promise<any[]> {
    return await db.select()
      .from(privateMessages)
      .where(or(
        and(eq(privateMessages.senderId, userId1), eq(privateMessages.receiverId, userId2)),
        and(eq(privateMessages.senderId, userId2), eq(privateMessages.receiverId, userId1))
      ))
      .orderBy(privateMessages.createdAt);
  }

  async getUserProgress(userId: string): Promise<any> {
    const [progress] = await db.select().from(userProgress).where(eq(userProgress.userId, userId));
    return progress?.data || {};
  }

  async updateUserProgress(userId: string, data: any): Promise<any> {
    const existing = await this.getUserProgress(userId);
    const newData = { ...existing, ...data };
    const [updated] = await db.insert(userProgress)
      .values({ userId, data: newData })
      .onConflictDoUpdate({
        target: userProgress.userId,
        set: { data: newData, updatedAt: new Date() }
      })
      .returning();
    return updated;
  }

  async createMatch(initiatorId: string, targetId: string, artworkId: number): Promise<Match> {
    const [match] = await db.insert(matches).values({ initiatorId, targetId, artworkId, status: "pending" }).returning();
    return match;
  }

  async getPendingMatches(userId: string): Promise<(Match & { artwork: Artwork, initiator: User })[]> {
    const results = await db.select().from(matches)
      .where(and(eq(matches.targetId, userId), eq(matches.status, "pending")))
      .leftJoin(artworks, eq(matches.artworkId, artworks.id))
      .leftJoin(users, eq(matches.initiatorId, users.id));
    return results.map(r => ({ ...r.matches, artwork: r.artworks!, initiator: r.users! }));
  }

  async getMatch(id: number): Promise<Match | undefined> {
    const [match] = await db.select().from(matches).where(eq(matches.id, id));
    return match;
  }

  async updateMatchStatus(id: number, status: "accepted" | "rejected"): Promise<Match> {
    const [updated] = await db.update(matches).set({ status }).where(eq(matches.id, id)).returning();
    return updated;
  }

  async createCollaborationSession(artworkId: number): Promise<CollaborationSession> {
    const [session] = await db.insert(collaborationSessions).values({ artworkId }).returning();
    return session;
  }

  async getCollaborationSession(id: number): Promise<(CollaborationSession & { artwork: Artwork }) | undefined> {
    const result = await db.select().from(collaborationSessions)
      .where(eq(collaborationSessions.id, id))
      .leftJoin(artworks, eq(collaborationSessions.artworkId, artworks.id));
    if (!result.length) return undefined;
    return { ...result[0].collaboration_sessions, artwork: result[0].artworks! };
  }

  async createMessage(sessionId: number, senderId: string, content: string): Promise<Message> {
    const [message] = await db.insert(messages).values({ sessionId, senderId, content }).returning();
    return message;
  }

  async getMessages(sessionId: number): Promise<(Message & { sender: User })[]> {
    const results = await db.select().from(messages)
      .where(eq(messages.sessionId, sessionId))
      .leftJoin(users, eq(messages.senderId, users.id))
      .orderBy(messages.createdAt);
    return results.map(r => ({ ...r.messages, sender: r.users! }));
  }

  async addFriend(userId: string, friendId: string): Promise<Friend> {
    const [friend] = await db.insert(friends).values({ userId, friendId, status: "pending" }).returning();
    return friend;
  }

  async getFriends(userId: string): Promise<User[]> {
    const results = await db.select().from(friends)
      .where(and(or(eq(friends.userId, userId), eq(friends.friendId, userId)), eq(friends.status, "accepted")))
      .leftJoin(users, or(eq(users.id, friends.userId), eq(users.id, friends.friendId)));
    return results.map(r => r.users!).filter(u => u.id !== userId);
  }

  async getPendingFriendRequests(userId: string): Promise<(Friend & { user: User })[]> {
    const results = await db.select().from(friends)
      .where(and(eq(friends.friendId, userId), eq(friends.status, "pending")))
      .leftJoin(users, eq(users.id, friends.userId));
    return results.map(r => ({ ...r.friends, user: r.users! }));
  }

  async updateFriendStatus(id: number, status: "accepted"): Promise<Friend> {
    const [updated] = await db.update(friends).set({ status }).where(eq(friends.id, id)).returning();
    return updated;
  }

  async createNotification(notification: Omit<Notification, "id" | "createdAt" | "isRead">): Promise<Notification> {
    const [notif] = await db.insert(notifications).values(notification).returning();
    return notif;
  }

  async getNotifications(userId: string): Promise<(Notification & { from: User | null })[]> {
    const results = await db.select().from(notifications)
      .where(eq(notifications.userId, userId))
      .leftJoin(users, eq(users.id, notifications.fromId))
      .orderBy(desc(notifications.createdAt));
    return results.map(r => ({ ...r.notifications, from: r.users }));
  }

  async markNotificationRead(id: number): Promise<void> {
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
  }
}

export const storage = new DatabaseStorage();
