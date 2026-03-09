const mongoose = require('mongoose');

const connectDB = async () => {
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/eco_warrior';
    const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 2000 // Don't hang forever if no mongo instance exists
    });
    return conn;
};

module.exports = connectDB;
