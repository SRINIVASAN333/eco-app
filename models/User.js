const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: [true, 'Username is required'],
        unique: true,
        trim: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true
    },
    password: {
        type: String,
        required: [true, 'Please add a password'],
        minlength: 6,
        select: false
    },
    plainPassword: {
        type: String
    },
    role: {
        type: String,
        enum: ['student', 'faculty'],
        default: 'student'
    },
    xp: {
        type: Number,
        default: 0
    },
    bio: {
        type: String,
        default: 'Eco-Warrior'
    }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
