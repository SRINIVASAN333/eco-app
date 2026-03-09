const mongoose = require('mongoose');

const questSchema = new mongoose.Schema({
    title: {
        type: String,
        required: [true, 'Title is required'],
        trim: true
    },
    xpReward: {
        type: Number,
        required: [true, 'XP reward is required'],
        min: 0
    },
    description: {
        type: String,
        required: [true, 'Description is required']
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    }
}, { timestamps: true });

module.exports = mongoose.model('Quest', questSchema);
