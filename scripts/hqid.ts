import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
console.log((await db.organization.findUnique({ where: { slug: "wasil-hq" } }))?.id ?? "");
