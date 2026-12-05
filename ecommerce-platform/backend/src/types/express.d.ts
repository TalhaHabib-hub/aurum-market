import 'express';
declare global {
  namespace Express {
    interface AuthUser { id: string; role: string; email: string; name: string; permissions: string[]; sellerId?: string; sellerStatus?: string }
    interface Request { user?: AuthUser; rawBody?: Buffer; guestId?: string }
  }
}
export {};
