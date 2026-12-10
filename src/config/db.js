const mysql = require('mysql2/promise');
const env = require('./env');

const pool = mysql.createPool({
    ...env.db,

    ssl: {
        rejectUnauthorized: true
    },

    waitForConnections: true,
    queueLimit: 0
});

module.exports = pool;