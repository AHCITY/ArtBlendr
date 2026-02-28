import { z } from 'zod';
import { insertArtworkSchema, artworks, matches, collaborationSessions, messages } from './schema';

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  notFound: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
  unauthorized: z.object({
    message: z.string(),
  }),
};

export const api = {
  artworks: {
    list: {
      method: 'GET' as const,
      path: '/api/artworks' as const,
      responses: {
        200: z.array(z.custom<typeof artworks.$inferSelect>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/artworks' as const,
      input: insertArtworkSchema,
      responses: {
        201: z.custom<typeof artworks.$inferSelect>(),
        400: errorSchemas.validation,
        401: errorSchemas.unauthorized,
      },
    },
    get: {
      method: 'GET' as const,
      path: '/api/artworks/:id' as const,
      responses: {
        200: z.custom<typeof artworks.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/artworks/:id' as const,
      input: z.object({ content: z.any() }), // For updating canvas
      responses: {
        200: z.custom<typeof artworks.$inferSelect>(),
        403: errorSchemas.unauthorized,
        404: errorSchemas.notFound,
      },
    }
  },
  matches: {
    create: {
      method: 'POST' as const,
      path: '/api/matches' as const,
      input: z.object({
        targetId: z.string(),
        artworkId: z.number(),
      }),
      responses: {
        201: z.custom<typeof matches.$inferSelect>(),
        401: errorSchemas.unauthorized,
      },
    },
    list: {
      method: 'GET' as const,
      path: '/api/matches' as const, // Pending requests for current user
      responses: {
        200: z.array(z.custom<typeof matches.$inferSelect & { artwork: typeof artworks.$inferSelect, initiator: any }>()),
      },
    },
    respond: {
      method: 'POST' as const,
      path: '/api/matches/:id/respond' as const,
      input: z.object({
        status: z.enum(["accepted", "rejected"]),
      }),
      responses: {
        200: z.object({
          match: z.custom<typeof matches.$inferSelect>(),
          sessionId: z.number().optional()
        }),
        404: errorSchemas.notFound,
      },
    }
  },
  collaboration: {
    get: {
      method: 'GET' as const,
      path: '/api/collaboration/:id' as const,
      responses: {
        200: z.custom<typeof collaborationSessions.$inferSelect & { artwork: typeof artworks.$inferSelect, messages: typeof messages.$inferSelect[] }>(),
        404: errorSchemas.notFound,
      },
    },
    messages: {
        list: {
            method: 'GET' as const,
            path: '/api/collaboration/:id/messages' as const,
            responses: {
                200: z.array(z.custom<typeof messages.$inferSelect & { sender: any }>()),
            }
        }
    }
  },
  friends: {
    add: {
      method: 'POST' as const,
      path: '/api/friends' as const,
      input: z.object({ friendId: z.string() }),
      responses: {
        201: z.any(),
        401: errorSchemas.unauthorized,
      }
    },
    list: {
      method: 'GET' as const,
      path: '/api/friends' as const,
      responses: {
        200: z.array(z.any()),
      }
    },
    suggestions: {
      method: 'GET' as const,
      path: '/api/friends/suggestions' as const,
      responses: {
        200: z.array(z.any()),
      }
    }
  },
  notifications: {
    list: {
      method: 'GET' as const,
      path: '/api/notifications' as const,
      responses: {
        200: z.array(z.any()),
      }
    },
    read: {
      method: 'POST' as const,
      path: '/api/notifications/:id/read' as const,
      responses: {
        200: z.any(),
      }
    }
  }
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
