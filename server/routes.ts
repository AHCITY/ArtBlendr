import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { setupAuth, registerAuthRoutes } from "./replit_integrations/auth";
import { insertArtworkSchema } from "@shared/schema";
import { Server as SocketIOServer } from "socket.io";

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // Auth setup
  await setupAuth(app);
  registerAuthRoutes(app);

  // API Routes
  app.get("/api/artworks", async (req, res) => {
    const artworks = await storage.getArtworks();
    res.json(artworks);
  });

  app.get("/api/artworks/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const artwork = await storage.getArtwork(id);
    if (!artwork) return res.status(404).json({ message: "Artwork not found" });
    res.json(artwork);
  });

  app.post("/api/artworks", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    
    // Force ownerId from session
    const userId = (req.user as any).claims.sub;
    const validatedData = insertArtworkSchema.parse(req.body);
    const data = { ...validatedData, ownerId: userId, isCollab: req.body.isCollab || false };
    
    const artwork = await storage.createArtwork(data);
    res.status(201).json(artwork);
  });

  app.put("/api/artworks/:id", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    
    const id = parseInt(req.params.id);
    const artwork = await storage.getArtwork(id);
    if (!artwork) return res.status(404).json({ message: "Artwork not found" });

    const userId = (req.user as any).claims.sub;
    if (artwork.ownerId !== userId) {
        return res.status(403).json({ message: "Only owner can update" });
    }

    const updated = await storage.updateArtworkContent(id, req.body.content, req.body.previewImageUrl);
    res.json(updated);
  });

  // Chat Routes
  app.get("/api/chat/:friendId", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const messages = await storage.getPrivateMessages(userId, req.params.friendId);
    res.json(messages);
  });

  app.post("/api/chat", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const { receiverId, content } = req.body;
    const msg = await storage.createPrivateMessage(userId, receiverId, content);
    res.status(201).json(msg);
  });

  // Account Data / Progress Routes
  app.get("/api/progress", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const data = await storage.getUserProgress(userId);
    res.json(data);
  });

  app.post("/api/progress", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const updated = await storage.updateUserProgress(userId, req.body);
    res.json(updated);
  });

  // Matches
  app.post("/api/matches", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    
    const userId = (req.user as any).claims.sub;
    const { targetId, artworkId } = req.body;
    
    const match = await storage.createMatch(userId, targetId, artworkId);
    
    // Create notification for target
    await storage.createNotification({
      userId: targetId,
      type: "collab_request",
      fromId: userId,
      referenceId: artworkId,
    });
    
    res.status(201).json(match);
  });

  app.post("/api/matches/:id/respond", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    
    const id = parseInt(req.params.id);
    const { status } = req.body;
    const match = await storage.getMatch(id);
    
    if (!match) return res.status(404).json({ message: "Match not found" });
    
    const userId = (req.user as any).claims.sub;
    if (match.targetId !== userId) return res.status(403).json({ message: "Not authorized" });

    const updatedMatch = await storage.updateMatchStatus(id, status);
    
    let sessionId: number | undefined;
    if (status === "accepted") {
        const session = await storage.createCollaborationSession(match.artworkId);
        sessionId = session.id;
        
        // Notify initiator
        await storage.createNotification({
          userId: match.initiatorId,
          type: "collab_accepted",
          fromId: userId,
          referenceId: sessionId,
        });
    }

    res.json({ match: updatedMatch, sessionId });
  });

  // Friends
  app.get("/api/friends/suggestions", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const allUsers = await storage.getUsers();
    res.json(allUsers.filter(u => u.id !== userId));
  });

  app.post("/api/friends", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const { friendId } = req.body;
    const friend = await storage.addFriend(userId, friendId);
    
    await storage.createNotification({
      userId: friendId,
      type: "friend_request",
      fromId: userId,
      referenceId: friend.id,
    });
    
    res.status(201).json(friend);
  });

  app.get("/api/friends", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const friends = await storage.getFriends(userId);
    res.json(friends);
  });

  // Notifications
  app.get("/api/notifications", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    const userId = (req.user as any).claims.sub;
    const notifs = await storage.getNotifications(userId);
    res.json(notifs);
  });

  app.post("/api/notifications/:id/read", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    await storage.markNotificationRead(parseInt(req.params.id));
    res.json({ success: true });
  });

  // Seeding
  (async () => {
    try {
        const existingArt = await storage.getArtworks();
        if (existingArt.length === 0) {
            console.log("Seeding database...");
            const { users, artworks, notifications } = await import("@shared/schema");
            const { db } = await import("./db");
            const { eq } = await import("drizzle-orm");
            
            // Create or get seed user
            let [user] = await db.select().from(users).where(eq(users.email, "artist@artblendr.com"));
            
            if (!user) {
                [user] = await db.insert(users).values({
                    email: "artist@artblendr.com",
                    firstName: "Guest",
                    lastName: "Artist",
                    profileImageUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=ArtBlendr"
                }).returning();
            }

            // Create another user for demo collab
            let [demoUser] = await db.select().from(users).where(eq(users.email, "demo@artblendr.com"));
            if (!demoUser) {
              [demoUser] = await db.insert(users).values({
                email: "demo@artblendr.com",
                firstName: "Demo",
                lastName: "User",
                profileImageUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Demo"
              }).returning();
            }

            // Create some artworks
            const sampleArt = [
                {
                    title: "Neon Abstract",
                    description: "A vibrant mix of shapes and colors.",
                    ownerId: user.id,
                    isCollab: false,
                    content: [
                        { id: "1", type: "rect", x: 50, y: 50, width: 100, height: 100, fill: "#ff0055" },
                        { id: "2", type: "circle", x: 200, y: 200, radius: 50, fill: "#00ccff" }
                    ]
                },
                {
                    title: "Minimalist Lines",
                    description: "Simple geometric composition.",
                    ownerId: user.id,
                    isCollab: false,
                    content: [
                        { id: "3", type: "line", points: [50, 50, 200, 200], stroke: "#000000", strokeWidth: 5 },
                        { id: "4", type: "rect", x: 400, y: 300, width: 100, height: 100, fill: "#333333", rotation: 45 }
                    ]
                }
            ];

            const [art1] = await db.insert(artworks).values(sampleArt).returning();

            // Auto-send a demo collaboration request
            await storage.createMatch(demoUser.id, user.id, art1.id);
            await storage.createNotification({
              userId: user.id,
              type: "collab_request",
              fromId: demoUser.id,
              referenceId: art1.id,
            });

            console.log("Seeding complete!");
        }
    } catch (error) {
        console.error("Error seeding database:", error);
    }
  })();
  
  // Socket.io Setup
  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
  });

  io.on("connection", (socket) => {
    console.log("New client connected", socket.id);

    socket.on("join-room", (roomId) => {
        socket.join(`room-${roomId}`);
        console.log(`Socket ${socket.id} joined room-${roomId}`);
    });

    socket.on("draw-update", (data) => {
        // data: { roomId, elements }
        socket.to(`room-${data.roomId}`).emit("draw-update", data.elements);
    });

    socket.on("chat-message", async (data) => {
        // data: { roomId, userId, content }
        try {
            const message = await storage.createMessage(parseInt(data.roomId), data.userId, data.content);
            const user = await storage.getUser(data.userId);
            io.to(`room-${data.roomId}`).emit("chat-message", { ...message, sender: user });
            
            // NEW: Push real-time notification to the other user in room
            // In a real app we'd find the other participant ID
        } catch (e) {
            console.error("Error saving message", e);
        }
    });

    socket.on("notify-user", (userId) => {
      io.to(`user-${userId}`).emit("refresh-notifications");
    });

    socket.on("join-user-room", (userId) => {
      socket.join(`user-${userId}`);
    });

    socket.on("disconnect", () => {
        console.log("Client disconnected", socket.id);
    });
  });

  return httpServer;
}
