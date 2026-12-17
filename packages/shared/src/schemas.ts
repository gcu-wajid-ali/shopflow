import { z } from "zod";

export const registerBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  fullName: z.string().min(1).max(200).optional(),
});

export const loginBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const productCreateSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  pricePence: z.number().int().positive(),
  stock: z.number().int().nonnegative().default(0),
  sku: z.string().min(1).max(64).optional(),
});

export const cartItemBodySchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
});

export const notifyBodySchema = z.object({
  userId: z.string().uuid(),
  orderId: z.string().uuid(),
  message: z.string().min(1).max(1000),
  channel: z.enum(["email", "sms", "push"]).default("email"),
});

export const authUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const productSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  pricePence: z.number().int(),
  stock: z.number().int(),
  sku: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const cartItemSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().int(),
  productName: z.string().optional(),
  pricePence: z.number().int().optional(),
});

export const orderSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  status: z.string(),
  totalPence: z.number().int(),
  createdAt: z.string().datetime(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        productName: z.string(),
        quantity: z.number().int(),
        unitPricePence: z.number().int(),
      })
    )
    .optional(),
});

export const notificationSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  orderId: z.string().uuid().nullable(),
  message: z.string(),
  channel: z.string(),
  createdAt: z.string().datetime(),
});