import { closeDb, getDb } from "@/db/client";
import { seedDemoUser } from "@/db/seed";

function main() {
  const db = getDb();
  const result = seedDemoUser(db);
  if (result.seeded) {
    console.log(`Seeded demo workspace for user ${result.userId}`);
  } else {
    console.log(`Demo workspace already exists for user ${result.userId}`);
  }
  closeDb();
}

main();
