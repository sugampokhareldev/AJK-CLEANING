const path = require('path');
const fs = require('fs');
const { Low } = require('lowdb');
const { JSONFile } = require('lowdb/node');

// Database setup with lowdb
// For Render deployment, ensure we use a proper path that won't conflict with existing directories
// Default to local data directory for development, persistent disk for production
const defaultDbPath = process.env.NODE_ENV === 'production'
    ? '/var/data/ajk-cleaning/db.json'  // Persistent disk path for production
    : path.join(__dirname, '..', 'data', 'db.json');  // Local path for development

let dbPath = process.env.DB_PATH || defaultDbPath;

// Ensure the database path is valid and doesn't conflict with existing directories
let dbDir = path.dirname(dbPath);

// If the path points to an existing directory, use a subdirectory
if (fs.existsSync(dbPath) && fs.statSync(dbPath).isDirectory()) {
    console.warn(`Database path ${dbPath} is a directory, using subdirectory instead`);
    const newDbPath = path.join(dbPath, 'database.json');
    console.log(`Using database path: ${newDbPath}`);
    // Update the dbPath for the rest of the application
    dbPath = newDbPath;
    dbDir = path.dirname(dbPath);
}

// Ensure the directory exists
if (!fs.existsSync(dbDir)) {
    try {
        fs.mkdirSync(dbDir, { recursive: true });
        console.log(`✅ Created database directory: ${dbDir}`);
    } catch (error) {
        console.error(`❌ Failed to create database directory: ${dbDir}`);
        console.error('This might be a permissions issue or the persistent disk is not mounted.');
        throw error;
    }
}

const adapter = new JSONFile(dbPath);
const db = new Low(adapter, {
    submissions: [],
    admin_users: [],
    offline_messages: {},
    chats: {},
    analytics_events: [],
    bookings: [],
    subscriptions: [],
    quoteRequests: [],
    performance_metrics: []
});

// Initialize DB
async function initDB() {
    await db.read();
    db.data = db.data || {
        submissions: [],
        admin_users: [],
        offline_messages: {},
        chats: {},
        analytics_events: [],
        bookings: [],
        subscriptions: [],
        quoteRequests: [],
        performance_metrics: []
    };
    await db.write();
}

module.exports = { db, initDB };
