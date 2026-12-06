import "dotenv/config";
import "reflect-metadata";
import { createApp } from "./app";
import { PrismaService } from "./infrastructure/database/prisma.service";

const PORT = Number(process.env.PORT || 3000);

async function bootstrap() {
  const app = await createApp();
  app.enableShutdownHooks();

  try {
    const prisma = app.get(PrismaService);
    await prisma.checkConnection();
    console.log("Database connection successful");

    await app.listen(PORT);
    console.log(`PayLink API running on port ${PORT}`);
  } catch (error) {
    console.error("Failed to start PayLink:", error);
    await app.close();
    process.exit(1);
  }
}

bootstrap();
