const Database = require("better-sqlite3");

const db = new Database("kjvpn.db", {
  readonly: true,
  fileMustExist: true
});

try {
  const tables = db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
    ORDER BY name
  `).all();

  console.log("\nTABLES SQLITE KJVPN :\n");

  for (const table of tables) {
    console.log("- " + table.name);
  }

  console.log("\nVerification terminee.");
} finally {
  db.close();
}